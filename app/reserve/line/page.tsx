"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import MonthDatePicker from "../../../components/MonthDatePicker";
import reserveStyles from "../../../components/reserve.module.css";
import {
  formatDateLabel,
  generateBookableDates,
  getTodayYmdJst,
  isBookableDate,
} from "../../../lib/bookingDates";
import linePickupTimes from "../../../lib/linePickupTimes.json";
import { readDraft, writeDraft } from "../../../lib/reservationDraft";
import { useSheetClosedDays } from "../../../lib/useSheetClosedDays";

const LINE_MESSAGE_PREFIX = "予約日時";
const SAME_DAY_LEAD_MINUTES = 10;
const DEFAULT_LIFF_ID = "2009509077-h4xfkBQN";

type LiffClient = {
  init: (config: { liffId: string }) => Promise<void>;
  isInClient: () => boolean;
  sendMessages: (
    messages: Array<{ type: "text"; text: string }>,
  ) => Promise<void>;
  closeWindow: () => void;
};

declare global {
  interface Window {
    liff?: LiffClient;
  }
}

function readLiffId(): string {
  const fromEnv = process.env.NEXT_PUBLIC_LIFF_ID || "";
  if (typeof window === "undefined") return fromEnv || DEFAULT_LIFF_ID;
  const fromQuery = new URLSearchParams(window.location.search).get("liffId");
  return (fromQuery || fromEnv || DEFAULT_LIFF_ID).trim();
}

function loadLiffSdk(): Promise<void> {
  if (window.liff) return Promise.resolve();

  return new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[data-liff-sdk="true"]',
    );
    if (existing) {
      existing.addEventListener("load", () => resolve(), { once: true });
      existing.addEventListener("error", () => reject(new Error("liff")), {
        once: true,
      });
      return;
    }

    const script = document.createElement("script");
    script.src = "https://static.line-scdn.net/liff/edge/2/sdk.js";
    script.async = true;
    script.dataset.liffSdk = "true";
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("liff"));
    document.head.appendChild(script);
  });
}

function listTimesForDate(ymd: string, now = new Date()): string[] {
  if (!ymd || ymd !== getTodayYmdJst(now)) {
    return [...linePickupTimes];
  }

  const threshold = now.getTime() + SAME_DAY_LEAD_MINUTES * 60 * 1000;
  const [year, month, day] = ymd.split("-").map(Number);

  return linePickupTimes.filter((time) => {
    const [hour, minute] = time.split(":").map(Number);
    const pickup = Date.UTC(year, month - 1, day, hour - 9, minute, 0);
    return pickup >= threshold;
  });
}

export default function LineReserveCalendarPage() {
  const router = useRouter();
  const minYmd = useMemo(() => getTodayYmdJst(), []);
  const { closedDates, loaded: closedDatesLoaded } = useSheetClosedDays();
  const [selectedDate, setSelectedDate] = useState("");
  const [selectedTime, setSelectedTime] = useState("");
  const [inLine, setInLine] = useState(false);
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!closedDatesLoaded) return;

    const firstDate = generateBookableDates(1, 0, minYmd, closedDates)[0] || "";
    setSelectedDate((current) =>
      current && isBookableDate(current, minYmd, closedDates)
        ? current
        : firstDate,
    );
  }, [closedDates, closedDatesLoaded, minYmd]);

  useEffect(() => {
    let cancelled = false;

    async function connectLine() {
      const liffId = readLiffId();
      if (!liffId) return;

      try {
        await loadLiffSdk();
        if (!window.liff || cancelled) return;
        await window.liff.init({ liffId });
        if (!cancelled) setInLine(window.liff.isInClient());
      } catch {
        if (!cancelled) setInLine(false);
      }
    }

    connectLine();

    return () => {
      cancelled = true;
    };
  }, []);

  const availableTimes = useMemo(
    () => (selectedDate ? listTimesForDate(selectedDate) : [...linePickupTimes]),
    [selectedDate],
  );

  useEffect(() => {
    if (selectedTime && !availableTimes.includes(selectedTime)) {
      setSelectedTime("");
    }
  }, [availableTimes, selectedTime]);

  function continueOnWeb() {
    const draft = readDraft();
    writeDraft({
      ...draft,
      pickupDate: selectedDate,
      pickupTime: selectedTime,
    });
    router.push(draft.items.length > 0 ? "/reserve/customer" : "/menu");
  }

  async function openedInLine(): Promise<boolean> {
    if (inLine && window.liff) return true;

    const liffId = readLiffId();
    if (!liffId) return false;

    try {
      await loadLiffSdk();
      if (!window.liff) return false;
      await window.liff.init({ liffId });
      const inside = window.liff.isInClient();
      setInLine(inside);
      return inside;
    } catch {
      return false;
    }
  }

  async function handleSend() {
    if (!selectedDate || !selectedTime || sending) return;

    if (await openedInLine()) {
      const liff = window.liff;
      if (!liff) {
        continueOnWeb();
        return;
      }

      setSending(true);
      setMessage("");

      try {
        await liff.sendMessages([
          {
            type: "text",
            text: `${LINE_MESSAGE_PREFIX}|${selectedDate}|${selectedTime}`,
          },
        ]);
        liff.closeWindow();
      } catch {
        setSending(false);
        setMessage("LINEへの送信に失敗しました。もう一度お試しください。");
      }
      return;
    }

    continueOnWeb();
  }

  return (
    <main className="min-h-screen bg-stone-50 px-4 py-6 text-stone-800">
      <div className="mx-auto max-w-4xl">
        <div className="mb-4">
          <p className="text-sm tracking-[0.2em] text-amber-700">RESERVE</p>
          <h1 className={`mt-1 ${reserveStyles.reserveTitle}`}>受取日時を選択</h1>
          <p className="mt-2 text-sm text-stone-600">
            Web予約と同じカレンダーです。毎週火曜日は定休日です。
          </p>
        </div>

        <section className="rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-semibold">受取日</h2>
          <p className="mt-1 text-sm text-stone-600">
            ご希望の日付を選択してください。
          </p>
          <div className="mt-4">
            <MonthDatePicker
              value={selectedDate}
              onChange={setSelectedDate}
              minYmd={minYmd}
              closedDates={closedDates}
            />
          </div>
        </section>

        <section className="mt-5 rounded-3xl border border-stone-200 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-semibold">受取時間</h2>
          <p className="mt-1 text-sm text-stone-600">
            ご希望の受取時間を選択してください。
          </p>
          <div className="mt-4 grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-5">
            {availableTimes.map((time) => {
              const active = selectedTime === time;
              return (
                <button
                  key={time}
                  type="button"
                  onClick={() => setSelectedTime(time)}
                  className={[
                    "rounded-2xl border px-4 py-3 text-center text-sm font-medium transition",
                    active
                      ? "border-amber-800 bg-amber-900 text-white"
                      : "border-stone-200 bg-stone-50 hover:bg-stone-100",
                  ].join(" ")}
                >
                  {time}
                </button>
              );
            })}
          </div>
        </section>

        <section className="mt-5 rounded-3xl border border-amber-200 bg-amber-50 p-5 shadow-sm">
          <h2 className="text-base font-semibold">選択中の内容</h2>
          <div className="mt-3 space-y-2 text-sm text-stone-700">
            <div className="flex items-center justify-between">
              <span>受取日</span>
              <span>{selectedDate ? formatDateLabel(selectedDate) : "未選択"}</span>
            </div>
            <div className="flex items-center justify-between">
              <span>受取時間</span>
              <span>{selectedTime || "未選択"}</span>
            </div>
          </div>
        </section>

        {message ? (
          <p className="mt-4 text-sm leading-6 text-amber-900">{message}</p>
        ) : null}

        <div className={`mt-6 ${reserveStyles.reserveActionRow}`}>
          <button
            type="button"
            onClick={handleSend}
            disabled={!selectedDate || !selectedTime || sending}
            className={`${reserveStyles.reserveBtn} ${reserveStyles.reserveBtnPrimary}`}
          >
            {sending ? "送信しています…" : "この日時で予約を進める"}
          </button>
        </div>
      </div>
    </main>
  );
}
