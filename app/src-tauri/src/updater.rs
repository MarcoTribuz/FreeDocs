//! In-app updates on macOS, through Sparkle.
//!
//! **The framework is loaded at run time, never linked.** Only the release build
//! carries `Contents/Frameworks/Sparkle.framework` (`tauri.updater.conf.json`,
//! staged by `app/packaging/sparkle.py`). A checkout, a fork, the portable
//! bundle, Linux and Windows do not, and there this module finds nothing and the
//! window shows no update controls. Presence of the file is the whole switch, the
//! rule `portable_env` already follows, so no build has to say what it is and
//! `cargo test` needs no framework on disk. `tauri-plugin-sparkle-updater` links
//! it at build time and exposes 45 commands to the webview; this needs three.
//!
//! **Nothing is checked until the person says yes.** `SUEnableAutomaticChecks` is
//! left out of the Info.plist on purpose: absent, Sparkle asks once, on the second
//! launch, and does nothing before the answer. Writing `true` there would be a
//! network call nobody agreed to.
//!
//! **This is the shell reaching the network, not the engine.** `core/egress.py`
//! still blocks the engine, which is what `network_blocked` describes. The
//! request carries no document and no system profile, and a scheduled check is
//! refused while the engine has a document in hand.
//!
//! The commands are not `async`, and that is load-bearing: Tauri runs those on
//! the main thread, which is the only one Sparkle may be called from.

use serde::Serialize;
use tauri::menu::{Menu, MenuItem, MenuItemKind};

#[derive(Serialize)]
pub struct Status {
    /// Whether Sparkle checks on its own. The person's answer, kept by Sparkle.
    automatic: bool,
}

/// Null when this build cannot update itself, which hides the controls.
#[tauri::command]
pub fn updater_status() -> Option<Status> {
    sparkle::automatic().map(|automatic| Status { automatic })
}

#[tauri::command]
pub fn updater_check() {
    sparkle::check();
}

#[tauri::command]
pub fn updater_set_automatic(on: bool) -> Option<Status> {
    sparkle::set_automatic(on);
    updater_status()
}

/// Start the updater and, where there is one, give it its menu item.
///
/// Sparkle's own question tells the person they can always check "from the
/// FreeDocs menu", so without the item that sentence is false.
pub fn start(app: &tauri::AppHandle, working: impl Fn() -> bool + 'static) {
    sparkle::start(working);
    if sparkle::automatic().is_none() {
        return;
    }
    if let Err(error) = add_menu_item(app) {
        eprintln!("no update item in the menu: {error}");
    }
}

/// In English, like the rest of the menu Tauri builds.
fn add_menu_item(app: &tauri::AppHandle) -> tauri::Result<()> {
    const ID: &str = "check-for-updates";
    let menu = Menu::default(app)?;
    if let Some(MenuItemKind::Submenu(first)) = menu.items()?.first() {
        // Second, after About: where every Mac app with an updater has it.
        let item = MenuItem::with_id(app, ID, "Check for Updates…", true, None::<&str>)?;
        first.insert(&item, 1)?;
    }
    app.set_menu(menu)?;
    app.on_menu_event(|_, event| {
        if event.id() == ID {
            sparkle::check();
        }
    });
    Ok(())
}

#[cfg(not(target_os = "macos"))]
mod sparkle {
    pub fn start(_working: impl Fn() -> bool + 'static) {}
    pub fn automatic() -> Option<bool> {
        None
    }
    pub fn check() {}
    pub fn set_automatic(_on: bool) {}
}

#[cfg(target_os = "macos")]
mod sparkle {
    use std::cell::RefCell;

    use objc2::rc::{Allocated, Retained};
    use objc2::runtime::{AnyClass, AnyObject, Bool, NSObject};
    use objc2::{define_class, msg_send, AnyThread, DefinedClass, MainThreadMarker, MainThreadOnly};
    use objc2_foundation::{ns_string, NSBundle, NSError, NSString};

    /// `SPUUpdateCheckUpdates`: the person pressed the button.
    const ASKED_FOR: isize = 0;

    thread_local! {
        /// Main thread only, which a thread-local states better than a lock
        /// would: from any other thread there is simply no updater. The delegate
        /// is kept because the controller holds it weakly.
        static UPDATER: RefCell<Option<Updater>> = const { RefCell::new(None) };
    }

    struct Updater {
        controller: Retained<AnyObject>,
        _delegate: Retained<Delegate>,
    }

    struct Ivars {
        working: Box<dyn Fn() -> bool>,
    }

    define_class!(
        #[unsafe(super(NSObject))]
        #[thread_kind = MainThreadOnly]
        #[ivars = Ivars]
        #[name = "FreeDocsUpdaterDelegate"]
        struct Delegate;

        impl Delegate {
            /// `SPUUpdaterDelegate`. The protocol is not declared, because its
            /// definition lives in a framework that may not be there; Sparkle
            /// asks with `respondsToSelector:`.
            #[unsafe(method(updater:mayPerformUpdateCheck:error:))]
            fn may_check(
                &self,
                _updater: &AnyObject,
                kind: isize,
                error: *mut *mut NSError,
            ) -> Bool {
                if kind == ASKED_FOR || !(self.ivars().working)() {
                    return Bool::YES;
                }
                if !error.is_null() {
                    let reason = NSError::new(1, ns_string!("FreeDocsUpdater"));
                    // SAFETY: a non-null `NSError **` out parameter, which by
                    // convention takes an autoreleased object.
                    unsafe { *error = Retained::autorelease_ptr(reason) };
                }
                Bool::NO
            }
        }
    );

    impl Delegate {
        fn new(main: MainThreadMarker, working: Box<dyn Fn() -> bool>) -> Retained<Self> {
            let this = Self::alloc(main).set_ivars(Ivars { working });
            // SAFETY: `NSObject`'s `init`, on a freshly allocated object.
            unsafe { msg_send![super(this), init] }
        }
    }

    /// Load the framework out of this bundle, if it is there.
    fn controller_class() -> Option<&'static AnyClass> {
        let frameworks = NSBundle::mainBundle().privateFrameworksPath()?;
        let path = format!("{frameworks}/Sparkle.framework");
        if !std::path::Path::new(&path).is_dir() {
            return None;
        }
        let bundle = NSBundle::initWithPath(NSBundle::alloc(), &NSString::from_str(&path))?;
        // SAFETY: runs the framework's initialisers. It is inside this signed
        // bundle, and library validation refuses one signed by anybody else.
        if !unsafe { bundle.load() } {
            eprintln!("updates unavailable: {path} did not load");
            return None;
        }
        AnyClass::get(c"SPUStandardUpdaterController")
    }

    /// Start Sparkle. `working` says whether a document is being processed.
    pub fn start(working: impl Fn() -> bool + 'static) {
        let Some(main) = MainThreadMarker::new() else {
            return;
        };
        let Some(class) = controller_class() else {
            return;
        };
        let delegate = Delegate::new(main, Box::new(working));
        // SAFETY: the documented initialiser, on the main thread, with the types
        // `SPUStandardUpdaterController.h` declares.
        let controller: Option<Retained<AnyObject>> = unsafe {
            let allocated: Allocated<AnyObject> = msg_send![class, alloc];
            msg_send![
                allocated,
                initWithStartingUpdater: true,
                updaterDelegate: &*delegate,
                userDriverDelegate: None::<&AnyObject>,
            ]
        };
        if let Some(controller) = controller {
            UPDATER.with_borrow_mut(|slot| {
                *slot = Some(Updater {
                    controller,
                    _delegate: delegate,
                });
            });
        }
    }

    /// The `SPUUpdater`, cloned out so no borrow is held while Sparkle runs: it
    /// may open a modal session and come back through a command.
    fn updater() -> Option<Retained<AnyObject>> {
        let controller = UPDATER.with_borrow(|slot| Some(slot.as_ref()?.controller.clone()))?;
        // SAFETY: a read-only object property.
        unsafe { msg_send![&*controller, updater] }
    }

    pub fn automatic() -> Option<bool> {
        let updater = updater()?;
        // SAFETY: a BOOL property, read on the main thread.
        Some(unsafe { msg_send![&*updater, automaticallyChecksForUpdates] })
    }

    pub fn set_automatic(on: bool) {
        if let Some(updater) = updater() {
            // SAFETY: as above, written.
            unsafe { msg_send![&*updater, setAutomaticallyChecksForUpdates: on] }
        }
    }

    pub fn check() {
        if let Some(updater) = updater() {
            // SAFETY: takes nothing and returns nothing; it opens Sparkle's window.
            unsafe { msg_send![&*updater, checkForUpdates] }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The state of every build but the release one. A checkout that crashed or
    /// showed a dead button here would be the switch failing.
    #[test]
    fn without_the_framework_there_is_no_updater() {
        sparkle::start(|| false);
        assert!(updater_status().is_none());
        updater_check();
        assert!(updater_set_automatic(true).is_none());
    }
}
