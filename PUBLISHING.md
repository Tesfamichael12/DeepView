# Publishing checklist

Code, tests, docs, licence and artwork are ready (version 1.2.0). The remaining steps happen in your accounts.

## 1. Repository

```bash
cd DeepView
./scripts/package.sh                 # builds dist/deepview-1.2.0.zip
git add -A && git commit -m "release 1.2.0"
git remote add origin <your-repo-url>
git push -u origin main
git tag v1.2.0 && git push --tags
```

## 2. Privacy policy URL

The public repo already hosts it, and the extension links to it from the welcome screen and Settings:

`https://github.com/Tesfamichael12/DeepView/blob/main/PRIVACY.md`

Paste that URL into the privacy-policy field of both store listings.

## 3. Store listing

- Copy the text, permission justifications and single-purpose statement from `store/LISTING.md`.
- Upload `icons/icon128.png` as the store icon.
- Upload `store/screenshot-1-chat.png`, `store/screenshot-2-history.png`, `store/screenshot-3-mcp.png`.
- Upload `store/promo-440x280.png` as the small promo tile.
- Upload `dist/deepview-1.2.0.zip`.

## 4. Before you click publish

- [ ] `python3 test/run_tests.py` → all pass
- [ ] `python3 test/mcp_bridge_check.py` → all pass
- [ ] Load the unpacked extension, set a real Gemini key, press **Test key**, start a session, and try typing a question and one Ask-mode action.
- [ ] Check the hosted privacy policy matches the Data disclosures in `store/LISTING.md`.
- [ ] Confirm the store console's data-usage form matches `PRIVACY.md`.
- [ ] Revoke any API key that was shared in chat and create a fresh one.
