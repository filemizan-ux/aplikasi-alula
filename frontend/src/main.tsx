import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import "@fontsource/baloo-2/600.css";
import "@fontsource/baloo-2/800.css";
import "@fontsource/nunito/500.css";
import "@fontsource/nunito/700.css";
import "./styles.css";
import { InstallPrompt } from "./install";
import { MusicButton } from "./music";
import { watchKeyboard } from "./keyboard";
import { api, hasFamilyToken, leaveParent, setSignedOutHandler, type Child } from "./api";
import { ChildArea } from "./child";
import { ParentArea } from "./parent";
import { FamilyLogin, ParentLogin, RegisterChild, WhoLearns } from "./start";
import { Loading, useLoad } from "./ui";

type Screen = "who" | "register" | "pin" | "parent" | { child: Child };

function Family() {
  const [screen, setScreen] = useState<Screen>("who");
  const children = useLoad(() => api<Child[]>("/children"), "family");
  const home = () => {
    leaveParent();
    children.reload();
    setScreen("who");
  };

  if (typeof screen === "object") return <ChildArea child={screen.child} leave={home} />;
  if (screen === "pin") return <ParentLogin done={() => setScreen("parent")} back={home} />;
  if (screen === "parent") return <ParentArea leave={home} />;

  if (!children.data) {
    return (
      <div className="app">
        <Loading error={children.error} retry={children.reload} />
      </div>
    );
  }

  // Pertama kali dipakai: langsung ke pendaftaran anak.
  if (screen === "register" || children.data.length === 0) {
    return (
      <RegisterChild
        back={children.data.length > 0 ? home : undefined}
        done={(child) => {
          children.setData([...children.data!, child]);
          setScreen("who");
        }}
      />
    );
  }

  return (
    <WhoLearns
      profiles={children.data}
      pick={(child) => setScreen({ child })}
      register={() => setScreen("register")}
      parent={() => setScreen("pin")}
    />
  );
}

function App() {
  const [signedIn, setSignedIn] = useState(hasFamilyToken);
  const [session, setSession] = useState(0);
  useEffect(() => {
    // Token habis: orang tua kembali ke pilih profil, perangkat kembali minta kode.
    setSignedOutHandler(() => {
      setSignedIn(hasFamilyToken());
      setSession((n) => n + 1);
    });
  }, []);
  return signedIn ? <Family key={session} /> : <FamilyLogin done={() => setSignedIn(true)} />;
}

watchKeyboard();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
    <MusicButton />
    <InstallPrompt />
  </StrictMode>,
);
