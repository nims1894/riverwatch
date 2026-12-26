# RiverWatch Secure Widget 0.7.3

This Android 2×2 widget uses the authenticated RiverWatch snapshot API. Sign in once with a registered RiverWatch account, then add the Secure widget to the launcher.

- Authentication: Firebase email/password and server-side allowed-account verification.
- Session: refresh credential encrypted by Android Keystore; password not saved.
- Data: authenticated POST snapshot; API authorization failure clears the session and stored snapshot.
- Schedule: static HUD, existing 10-minute non-wakeup inexact repeating schedule after sign-in; no polling when signed out or no widget is installed.
- Automatic refresh checks validated network connectivity and retries transient failures up to 3 times, targeting 5 seconds after each failed attempt. Android may defer background retry broadcasts. The failure marker appears only after the final retry; manual refresh is unchanged.
- Network failures preserve the last successful snapshot until sign-out or an authorization failure.
- APK package: com.riverwatch.widget.secure. The older public-data widget is retired once its legacy endpoint is archived.
- Source includes only public Firebase application configuration and the authenticated API endpoint, never a password or refresh credential.

Build: open widget/ in Android Studio or use the GitHub Actions widget build workflow.
