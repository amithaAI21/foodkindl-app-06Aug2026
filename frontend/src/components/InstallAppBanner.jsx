
import { useEffect, useState } from "react";
import {
  Download,
  X,
  Share,
  Smartphone,
  Leaf
} from "lucide-react";

import "../styles/InstallApp.css";

export default function InstallAppBanner() {
  const [installPrompt, setInstallPrompt] = useState(null);
  const [showBanner, setShowBanner] = useState(false);
  const [showInstructions, setShowInstructions] = useState(false);
  const [isIOS, setIsIOS] = useState(false);

  useEffect(() => {
    const standalone =
      window.matchMedia("(display-mode: standalone)").matches ||
      window.navigator.standalone === true;

    const dismissed =
      localStorage.getItem("foodkindl-install-dismissed");

    if (standalone || dismissed) return;

    const ua = navigator.userAgent;

    const ios =
      /iPhone|iPad|iPod/i.test(ua) ||
      (navigator.platform === "MacIntel" &&
        navigator.maxTouchPoints > 1);

    setIsIOS(ios);

    if (ios) {
      setShowBanner(true);
    }

    const handleInstallPrompt = (event) => {
      event.preventDefault();
      setInstallPrompt(event);
      setShowBanner(true);
    };

    const handleInstalled = () => {
      setShowBanner(false);
      setInstallPrompt(null);
      setShowInstructions(false);
      localStorage.setItem(
        "foodkindl-install-dismissed",
        "installed"
      );
    };

    window.addEventListener(
      "beforeinstallprompt",
      handleInstallPrompt
    );

    window.addEventListener(
      "appinstalled",
      handleInstalled
    );

    return () => {
      window.removeEventListener(
        "beforeinstallprompt",
        handleInstallPrompt
      );

      window.removeEventListener(
        "appinstalled",
        handleInstalled
      );
    };
  }, []);

  const handleInstall = async () => {
    if (isIOS) {
      setShowInstructions(true);
      return;
    }

    if (!installPrompt) {
      setShowInstructions(true);
      return;
    }

    installPrompt.prompt();

    const result = await installPrompt.userChoice;

    if (result.outcome === "accepted") {
      setShowBanner(false);
    }

    setInstallPrompt(null);
  };

  const handleClose = () => {
    setShowBanner(false);
    localStorage.setItem(
      "foodkindl-install-dismissed",
      "yes"
    );
  };

  if (!showBanner) return null;

  return (
    <>
      <div className="fk-install-banner">
        <div className="fk-install-icon">
          <Leaf size={25} />
        </div>

        <div className="fk-install-content">
          <strong>Get FoodKindl on your phone!</strong>
          <span>
            Your food community, one tap away.
          </span>
        </div>

        <button
          className="fk-install-button"
          onClick={handleInstall}
        >
          <Download size={16} />
          Install
        </button>

        <button
          className="fk-install-close"
          onClick={handleClose}
          aria-label="Dismiss install banner"
        >
          <X size={18} />
        </button>
      </div>

      {showInstructions && (
        <div
          className="fk-install-overlay"
          onClick={() => setShowInstructions(false)}
        >
          <div
            className="fk-install-modal"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              className="fk-modal-close"
              onClick={() => setShowInstructions(false)}
            >
              <X size={20} />
            </button>

            <div className="fk-modal-icon">
              <Smartphone size={30} />
            </div>

            <h2>Install FoodKindl</h2>

            {isIOS ? (
              <>
                <p>
                  Follow these steps in Safari to add
                  FoodKindl to your home screen.
                </p>

                <div className="fk-install-step">
                  <span>1</span>
                  Tap the Share button
                  <Share size={20} />
                </div>

                <div className="fk-install-step">
                  <span>2</span>
                  Select "Add to Home Screen"
                </div>

                <div className="fk-install-step">
                  <span>3</span>
                  Tap "Add" to finish.
                </div>
              </>
            ) : (
              <p>
                Open your browser menu and look for
                "Install app" or "Add to Home screen".
                Your browser may not support direct
                installation.
              </p>
            )}

            <button
              className="fk-modal-done"
              onClick={() => setShowInstructions(false)}
            >
              Got it
            </button>
          </div>
        </div>
      )}
    </>
  );
}
