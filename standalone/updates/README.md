# Update text without shipping a new binary

The [bulletin example](src/main.blood) downloads one title and message. It previews the change, waits for **Apply**, and saves the new and previous versions together. The UI changes only after storage succeeds. Run it with the bundled sample first.

```sh
standalone/plasma run ios standalone/updates
standalone/plasma run android standalone/updates emulator-5586
```

Choose **Preview sample**, then **Apply**. Restart the app to check persistence. **Roll back** restores the previous version. The highest accepted version stays saved, so checking again skips the rejected version. Use a higher number for the next release.

## Use a live feed

1. Create a JSON file from the repository root.

   ```sh
   standalone/plasma content standalone/updates --version 2 \
     --title "Open studio" --text "Doors open at 7 pm." > bulletin.json
   ```

2. Host the file at an HTTPS URL you control. Return the JSON directly and configure cache revalidation. The command only prints JSON.
3. Set `SOURCE` in `standalone/updates/src/main.blood` to the HTTPS URL and rebuild. **Check for updates** now requests that file. Publish future text changes at the same URL with increasing version numbers.

The example accepts schema 1 and app name `bulletin`. When adapting it, change the app name in the validator, bundled content, both default cards in `History` and `plasma.name` together. Keep the services kit for HTTP and storage. Limits are 96 UTF-8 bytes for the title, 1,024 for the text and 8,192 for the JSON body after download. The server should also limit response size. This example trusts the configured HTTPS origin and has no independent signature verification.

The feed is for display text only. It cannot replace Blood code, install packages or change native permissions. A new executable still requires a native release.

## Tests

Run `python3 standalone/tests/content.py` with Blood 0.0.28. It tests both the offline sample and the HTTPS request path using injected replies. It checks preview, cancellation, failed writes, rejected content, restart, rollback and replay of an old version. It never contacts a live endpoint.
