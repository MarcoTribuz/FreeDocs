# Privacy policy

FreeDocs is a desktop application developed by one person, Marco Tribuzio. This
policy covers the app as installed from the Microsoft Store, from the release page
on GitHub, or built from this repository.

## What FreeDocs collects

Nothing. FreeDocs has no account, no telemetry, no analytics, no crash reporting
and no advertising. The developer receives no information about you, your
machine or your documents.

## Your documents

Documents are read and written on your computer only. They are never uploaded,
and the engine that processes them refuses outbound network connections to
anything but your own machine while it works. [SECURITY.md](SECURITY.md)
describes exactly what that protection covers and what it does not.

## The three network connections FreeDocs can make

1. **The language model, once.** The first time a document is checked for names,
   the installed app downloads the model it uses (about 1.2 GB) from Hugging
   Face, a public model repository. That request carries no document content
   and nothing about you beyond what any download reveals to the server that
   serves it, such as your IP address. After that the model is read from disk.
   The portable version carries the model inside it and makes no such request.
2. **An optional local review.** If you switch on the review by a language model,
   FreeDocs sends the already-redacted text to an Ollama server. By default that
   is a server on your own computer; a server elsewhere is refused unless you
   name it explicitly.
3. **A check for a new version, on macOS only and only if you agree.** The app
   from the release page asks once whether it may look for updates. If you say
   yes, or press "Check now", it asks GitHub for the list of versions, and
   downloads the new one from there when you install it. The request carries the
   app's name and version and nothing about you or your documents, beyond what
   any download reveals, such as your IP address. The switch is in the settings.
   On Windows the Microsoft Store does this, under its own policy; the portable
   version never checks. On Ubuntu the app never checks either: its package adds
   an update source that is off, and if you switch it on the system asks GitHub.

On macOS, the app can also install the OCR engine Tesseract through Homebrew
when you ask it to. Homebrew downloads it from its own sources.

## Files FreeDocs writes

The redacted copies you ask for, in the folder you choose. If you ask for a key
file, it is written encrypted with your passphrase, and only there. The app
remembers its theme, its language and the location of a term list in its own
settings on your computer.

## Changes

Changes to this policy are made in this file, and its history on GitHub shows
every one of them.

## Contact

marco.tribuz@gmail.com, or an issue at
<https://github.com/MarcoTribuz/FreeDocs/issues>.
