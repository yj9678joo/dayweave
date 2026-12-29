import { useEffect, useState } from "react";
import { signIn } from "../features/auth/appleSignIn";
import { CalendarScreen } from "../screens/calendar/CalendarScreen";
import { SignInScreen } from "../screens/sign-in/SignInScreen";
import { backend } from "../shared/backend";
import { message } from "../shared/ui";

export default function Home() {
  const [owner, setOwner] = useState<string | null>(backend ? null : "local");
  const [error, setError] = useState("");

  useEffect(() => {
    if (!backend) return;
    const { data } = backend.auth.onAuthStateChange((_, session) =>
      setOwner(session?.user.id ?? ""),
    );
    return () => data.subscription.unsubscribe();
  }, []);

  if (owner) return <CalendarScreen key={owner} owner={owner} />;

  return (
    <SignInScreen
      loading={owner === null}
      error={error}
      onSignIn={() => signIn().catch((e) => setError(message(e)))}
    />
  );
}
