# RiverWatch Secure Widget 0.7.4

This Android 2×2 widget uses the authenticated RiverWatch snapshot API. Sign in once with a registered RiverWatch account, then add the Secure widget to the launcher.

- Authentication: Firebase email/password and server-side allowed-account verification.
- Session: refresh credential encrypted by Android Keystore; password not saved.
- Data: authenticated POST snapshot; API authorization failure clears the session and stored snapshot.
- Schedule: static HUD, existing 10-minute non-wakeup inexact repeating schedule after sign-in; no polling when signed out or no widget is installed.
- Automatic failures immediately show the existing `!` status. Recovery checks the same persisted failure flag after 5 seconds and invokes the exact same refresh routine as the manual button, up to 3 retries. Locked devices do not consume retries: pending recovery resumes after unlock, with a non-wakeup alarm backup. Android may defer background broadcasts. A normal manual press cancels pending recovery.
- Network failures preserve the last successful snapshot until sign-out or an authorization failure.
- APK package: com.riverwatch.widget.secure. The older public-data widget is retired once its legacy endpoint is archived.
- Source includes only public Firebase application configuration and the authenticated API endpoint, never a password or refresh credential.

Build: open widget/ in Android Studio or use the GitHub Actions widget build workflow.
