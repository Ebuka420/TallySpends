import { Redirect } from "expo-router";

// Retired replay deep links return to Settings without showing onboarding again.
export default function IntroPreviewScreen() {
  return <Redirect href="/settings" />;
}
