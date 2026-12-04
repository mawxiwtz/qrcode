---
name: generate-qr
description: Use when the user asks to turn text, a URL, or raw bytes into a QR Code Model 2 or rMQR image, SVG, or text representation.
---

Use the bundled Python 3.10+ CLI at `scripts/qrcode.py`, resolved relative to this file, in the Python execution environment available to the conversation. In a hosted ChatGPT conversation, run it in the chat's sandbox. The CLI uses the standard library.

When the execution tool takes Python code, run the CLI with `subprocess.run([sys.executable, "-B", str(script), "-f", "png", "-o", str(output)], input=text.encode("utf-8"), check=True, capture_output=True)`. Here `script` is the resolved path to the bundled CLI, `output` is a writable artifact path, and `text` is the user's literal input.

For example, from this skill directory run:

```sh
printf '%s' 'https://example.com/' | python3 -B scripts/qrcode.py -f png -o qr.png
```

On Windows, use `py -3 -B` if that is the available Python launcher.

- Preserve the exact text the user wants encoded, including whitespace and line breaks. Treat URLs as strings.
- Default to PNG and the CLI's default Model 2 settings. Use the corresponding CLI options when the user requests rMQR, a specific size, colors, or another supported format. Use `--help` for the available options.
- Pass text as UTF-8 bytes through standard input. When invoking through a shell, prefer redirecting from a file containing the exact text. Use a writable output location for the task and pick an unused filename, unless the user supplied a destination.
- For raw bytes, add `--binary` and send the original bytes through standard input. Use `input=payload` with a Python `bytes` value or redirect from a binary file with `< payload.bin`. Omit the positional data argument.
- After the command succeeds, return the resulting file as an image or file artifact using the chat client's available mechanism. In a ChatGPT sandbox, save the artifact under `/mnt/data` when available and link to it with a `sandbox:` URL. For PNG, show an image preview when supported and include a clickable file link. If the command fails or Python execution is unavailable, report the specific error or limitation.
