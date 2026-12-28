"use client";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
async function request(data: object) {
  const res = await fetch("/api/clock", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Bearer " + location.hash.slice(1),
    },
    body: JSON.stringify(data),
    cache: "no-store",
  });
  const result = await res.json();
  if (!res.ok) throw Error(result.error);
  return result;
}
export default function Clock() {
  const video = useRef<HTMLVideoElement>(null);
  const [info, set] = useState<{
    name: string;
    site: string;
    kind: string;
    radius: number;
  }>();
  const [msg, say] = useState("Checking your link…");
  const [shift, select] = useState("Day");
  const [busy, wait] = useState(false);
  const [live, show] = useState(false);
  const stream = useRef<MediaStream | null>(null);
  function stop() {
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    show(false);
  }
  useEffect(() => {
    let active = true;
    request({ kind: "status" })
      .then((x) => {
        if (active) {
          set(x);
          select(x.shift || "Day");
          say("");
        }
      })
      .catch((e) => say(e.message));
    function hide() {
      if (document.hidden) stop();
    }
    document.addEventListener("visibilitychange", hide);
    return () => {
      active = false;
      document.removeEventListener("visibilitychange", hide);
      stream.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);
  async function capture() {
    if (!info || busy) return;
    wait(true);
    try {
      if (!live) {
        say("Allow camera access.");
        const media = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "user" },
          audio: false,
        });
        if (!video.current) {
          media.getTracks().forEach((t) => t.stop());
          return;
        }
        stream.current = media;
        video.current.srcObject = media;
        show(true);
        await video.current.play();
        say("Keep your face in view.");
        return;
      }
      say("Checking GPS…");
      const { coords, timestamp } = await new Promise<GeolocationPosition>(
        (resolve, reject) =>
          navigator.geolocation.getCurrentPosition(resolve, reject, {
            enableHighAccuracy: true,
            timeout: 18000,
            maximumAge: 0,
          }),
      );
      const v = video.current!;
      if (!stream.current || v.readyState < 2)
        throw Error("Camera unavailable. Try again.");
      const c = document.createElement("canvas");
      c.width = 360;
      c.height = 420;
      const ctx = c.getContext("2d")!;
      const scale = Math.max(360 / v.videoWidth, 350 / v.videoHeight);
      ctx.drawImage(
        v,
        (360 - v.videoWidth * scale) / 2,
        (350 - v.videoHeight * scale) / 2,
        v.videoWidth * scale,
        v.videoHeight * scale,
      );
      stop();
      ctx.fillStyle = "#12273b";
      ctx.fillRect(0, 350, 360, 70);
      ctx.fillStyle = "white";
      ctx.font = "13px sans-serif";
      ctx.fillText(info.name + " · " + info.site, 10, 369, 340);
      ctx.fillText(
        coords.latitude.toFixed(6) +
          ", " +
          coords.longitude.toFixed(6) +
          "  ±" +
          Math.ceil(coords.accuracy) +
          " m",
        10,
        390,
      );
      ctx.fillText(
        new Date(timestamp).toLocaleString("en-IN", {
          timeZone: "Asia/Kolkata",
        }) + " IST",
        10,
        410,
      );
      say("Verifying attendance…");
      const result = await request({
        shift,
        kind: info.kind,
        lat: coords.latitude,
        lng: coords.longitude,
        accuracy: coords.accuracy,
        timestamp,
        photo: c.toDataURL("image/jpeg", 0.65).split(",")[1],
      });
      set({ ...info, kind: result.kind });
      say(result.message);
    } catch (e) {
      stop();
      say(
        e instanceof Error
          ? e.message
          : "Allow precise location and camera access, then retry.",
      );
    } finally {
      wait(false);
    }
  }
  return (
    <main className="min-h-screen bg-slate-100 p-4">
      <section className="mx-auto mt-6 max-w-md space-y-4 rounded-xl border bg-white p-5 shadow-sm">
        <p className="text-xs font-semibold uppercase tracking-widest text-emerald-700">
          Ratneswar Engineering
        </p>
        <h1 className="text-2xl font-semibold">Site attendance</h1>
        {info && (
          <>
            <p className="border-y py-3">
              <strong>{info.name}</strong>
              <br />
              {info.site} · {info.radius} m zone
            </p>
            <p className="text-sm text-slate-600">
              Only punch from a safe spot where photography is allowed. Your
              photo, GPS and time are shared with Admin and Owner for
              attendance. No background tracking. Contact the office if you
              cannot use the camera.
            </p>
          </>
        )}
        {info && info.kind !== "DONE" && (
          <label className="block text-sm">
            Shift
            <select
              className="mt-1 w-full rounded-md border bg-white p-3"
              value={shift}
              disabled={busy || info.kind === "OUT"}
              onChange={(e) => select(e.target.value)}
            >
              <option>Day</option>
              <option>Night</option>
            </select>
          </label>
        )}
        <video
          ref={video}
          playsInline
          muted
          className={live ? "w-full max-h-72 rounded-lg bg-black" : "hidden"}
        />
        <p role="status" className="font-medium">
          {msg}
        </p>
        {info && info.kind !== "DONE" ? (
          <Button
            disabled={busy}
            className="h-12 w-full bg-emerald-700"
            onClick={capture}
          >
            {live ? "Capture & submit" : "Open camera"} · Check{" "}
            {info.kind.toLowerCase()}
          </Button>
        ) : info ? (
          <p>Shift complete. Refresh before your next check-in.</p>
        ) : null}
        {live && (
          <Button disabled={busy} variant="outline" onClick={stop}>
            Cancel
          </Button>
        )}
        <button
          disabled={busy}
          className="block text-sm text-blue-700"
          onClick={() => location.reload()}
        >
          Refresh status
        </button>
      </section>
    </main>
  );
}
