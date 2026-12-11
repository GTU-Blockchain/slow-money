# Release Checklist (Admin Only — Stub)

**Teammates do not need anything in this file.** Daily development (`cd app && npm run android`) and `ci.yml` use Android debug signing automatically. Signed release APKs are cut once, near hackathon submission, by the repository admin.

## 1. Generate the Signing Key (One Time, Outside the Repo)

```bash
keytool -genkeypair -v -keystore slowmoney-release.keystore -alias slowmoney \
  -keyalg RSA -keysize 2048 -validity 10000
```

Back up the `.keystore` file and both passwords in a password manager. Never commit keystores (`*.keystore` is in `.gitignore`).

## 2. Configure the 4 GitHub Actions Secrets

Add these under **Settings → Secrets and variables → Actions**:

| Secret | Value |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | Base64-encoded `.keystore` file (`base64 -i slowmoney-release.keystore`) |
| `ANDROID_KEYSTORE_PASSWORD` | Keystore password |
| `ANDROID_KEY_ALIAS` | `slowmoney` |
| `ANDROID_KEY_PASSWORD` | Key password |

## 3. Cut a Release APK

1. Update `EXPO_PUBLIC_PROXY_URL`, `EXPO_PUBLIC_PROGRAM_ID`, and cluster/demo flags in `.github/workflows/release.yml` as needed.
2. Go to **Actions → Release APK → Run workflow** on `main`.
3. Download and install the APK on a clean Android emulator / Seeker device and verify the full flow before publishing the draft release.
