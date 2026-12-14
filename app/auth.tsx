import { Redirect, useLocalSearchParams } from "expo-router";

// Keep existing links working while each form has its own screen.
export default function AuthRedirect() {
  const { mode } = useLocalSearchParams<{ mode?: string }>();
  return <Redirect href={mode === "signup" ? "/signup" : "/login"} />;
}
