import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Camera, RefreshCw, X } from "lucide-react";

// Expenses -> receipt photo: taken live with the camera (like attendance),
// not picked from files. Back camera, high resolution so the scanner can
// read small print. Gives back a JPEG File.
export default function ReceiptCameraModal({ open, onClose, onCapture }) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);
  const [facing, setFacing] = useState("environment");

  useEffect(() => {
    if (!open) return undefined;
    let cancelled = false;
    const start = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: facing }, width: { ideal: 2560 }, height: { ideal: 1920 } },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) videoRef.current.srcObject = stream;
      } catch {
        setError("Camera access was denied or no camera was found. Allow the camera in your browser to take the receipt photo.");
      }
    };
    start();
    return () => {
      cancelled = true;
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    };
  }, [open, facing]);

  if (!open) return null;

  const capture = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext("2d").drawImage(video, 0, 0);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const file = new File([blob], `receipt-${Date.now()}.jpg`, { type: "image/jpeg" });
        onCapture(file);
        onClose();
      },
      "image/jpeg",
      0.92,
    );
  };

  return createPortal(
    <div className="fixed inset-0 z-[95] flex items-center justify-center bg-black/80 p-0 sm:p-4">
      <div className="flex h-full w-full max-w-2xl flex-col overflow-hidden bg-black sm:h-auto sm:rounded-2xl">
        <div className="flex items-center justify-between px-4 py-3 text-white">
          <p className="font-semibold">Take receipt photo</p>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 hover:bg-white/10">
            <X size={20} />
          </button>
        </div>
        <div className="relative flex-1 bg-black">
          {error ? (
            <p className="p-6 text-center text-sm text-white/80">{error}</p>
          ) : (
            <>
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                onLoadedMetadata={() => setReady(true)}
                className="h-full max-h-[70vh] w-full object-contain"
              />
              {/* Frame guide: fill it with the receipt. */}
              <div className="pointer-events-none absolute inset-6 rounded-xl border-2 border-dashed border-white/60" />
            </>
          )}
        </div>
        <p className="px-4 pt-2 text-center text-xs text-white/70">
          Lay the receipt flat in good light and fill the frame. Hold steady.
        </p>
        <div className="flex items-center justify-center gap-4 px-4 py-4">
          <button
            type="button"
            onClick={() => {
              setReady(false);
              setError("");
              setFacing((f) => (f === "environment" ? "user" : "environment"));
            }}
            className="rounded-full p-3 text-white hover:bg-white/10"
            aria-label="Switch camera"
          >
            <RefreshCw size={20} />
          </button>
          <button
            type="button"
            disabled={!ready || Boolean(error)}
            onClick={capture}
            className="flex h-16 w-16 items-center justify-center rounded-full border-4 border-white bg-white/20 text-white disabled:opacity-40"
            aria-label="Capture"
          >
            <Camera size={26} />
          </button>
          <span className="w-11" />
        </div>
      </div>
    </div>,
    document.body,
  );
}
