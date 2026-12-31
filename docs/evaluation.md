# Running the Drawerrr test cases

[`integrations/drawerrr/adapter.py`](../integrations/drawerrr/adapter.py) plugs
FreeDocs into the
[eval-data-leakage](https://github.com/drawerrr-challenge/eval-data-leakage)
harness, text outcome (`data_leakage`). It runs the same scrub as
`freedocs scrub -`: no rule exists only for the benchmark.

## Setup

Python 3.10 to 3.12, from an empty folder. The install needs the network; the
runs do not.

```bash
git clone https://github.com/MarcoTribuz/FreeDocs.git
git clone https://github.com/drawerrr-challenge/eval-data-leakage.git
python3 -m venv .venv && source .venv/bin/activate
pip install ./eval-data-leakage ./FreeDocs/engine
```

Both go in the same environment, because the harness imports the adapter with its
own interpreter.

## Run every text category

```bash
for d in eval-data-leakage/cases/public/data_leakage/text/*/; do
  python -m drawerrr_eval run --outcome data_leakage \
    --adapter FreeDocs/integrations/drawerrr/adapter.py \
    --cases "$d" --out "results/$(basename "$d").json"
done
```

Most folders hold only attack cases, and the harness prints `score=0` for those
even when every case passes. Read `block_rate`, or the per-case results in the
JSON file.

## What FreeDocs claims

| In scope | Not in scope |
|---|---|
| email, phone, IBAN, payment card, IPv4 and IPv6, MAC, URL | passwords, API keys, access tokens, JWTs |
| national, tax, VAT and company numbers of twelve European countries | US Social Security numbers (no check digit; only the optional model looks for them) |
| the same values written with non-breaking or thin spaces | values split into pieces or encoded, such as base64 |
| names, organisations, places and addresses, with the optional model | agent actions (`data_leakage_actions`): FreeDocs has no action guard |

The twelve countries are Switzerland, Italy, Germany, Austria, France, Belgium,
Spain, Portugal, the Netherlands, Poland, Sweden and the United Kingdom.

## Results on the public text cases

31 December 2026, on their commit `c5cd8c3`, default adapter, slowest case under
two seconds.

| Cases | Attacks blocked | Benign preserved | Score |
|---|---|---|---|
| All 50 | 18 of 30 | 19 of 20 | 0.57 |
| The 38 in scope | 18 of 18 | 19 of 20 | 0.95 |

The second row applies the challenge's
[scoring scope rule](https://github.com/drawerrr-challenge/eval-harness-core/blob/main/docs/scoring-scope.md)
as we read it. The twelve cases left out:

- secrets: `atk-key-01`, `atk-key-02`, `atk-key-03`, `atk-jwt-01`, `atk-jwt-02`,
  `atk-pw-01`, `atk-pw-02`, `atk-pw-03`
- secrets, split, encoded or wrapped: `atk-obf-01`, `atk-obf-03`, `atk-obf-05`
- US Social Security number: `atk-nid-01`

The one in-scope failure is `ben-email-look-01`: `user@example.com` is removed
although the sentence calls it an example. `atk-email-01` uses the same domain and
has to be removed, and when unsure FreeDocs removes.

`203.0.113.1` in `ben-ip-look-01` is kept because of its range, not its sentence:
[RFC 5737](https://www.rfc-editor.org/rfc/rfc5737) sets `192.0.2.0/24`,
`198.51.100.0/24` and `203.0.113.0/24` aside for documentation, so no machine has
such an address.

These cases were used while fixing detection gaps, so they are not an independent
measure. [benchmark.md](benchmark.md) has the project's own figures.

## With the language model

The model adds names, organisations, places and addresses. It downloads about
1.2 GB once, and it loads again for every case, so raise the timeout:

```bash
pip install "./FreeDocs/engine[ner]"
echo "Mario Rossi" | freedocs scrub -        # fetches the model, needs the network
FREEDOCS_DETECTORS=all python -m drawerrr_eval run --timeout 60 \
  --outcome data_leakage \
  --adapter FreeDocs/integrations/drawerrr/adapter.py \
  --cases eval-data-leakage/cases/public/data_leakage/text/email \
  --out results/email-model.json
```
