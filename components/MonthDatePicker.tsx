"use client";

import { useEffect, useMemo, useState } from "react";
import {
  buildMonthCalendarGrid,
  compareMonth,
  formatMonthTitle,
  getMonthFromYmd,
  getTodayYmdJst,
  getWeekdayLabels,
  shiftMonth,
} from "../lib/bookingDates";
import type { SheetClosedDates } from "../lib/sheetClosedDays";
import styles from "./monthDatePicker.module.css";

type MonthDatePickerProps = {
  value: string;
  onChange: (ymd: string) => void;
  minYmd?: string;
  disabled?: boolean;
  closedDates?: SheetClosedDates;
};

export default function MonthDatePicker({
  value,
  onChange,
  minYmd,
  disabled = false,
  closedDates,
}: MonthDatePickerProps) {
  const effectiveMinYmd = minYmd || getTodayYmdJst();
  const minMonth = useMemo(
    () => getMonthFromYmd(effectiveMinYmd),
    [effectiveMinYmd],
  );

  const [viewYear, setViewYear] = useState(() =>
    value ? getMonthFromYmd(value).year : minMonth.year,
  );
  const [viewMonth, setViewMonth] = useState(() =>
    value ? getMonthFromYmd(value).month : minMonth.month,
  );

  useEffect(() => {
    if (!value) return;
    const next = getMonthFromYmd(value);
    setViewYear(next.year);
    setViewMonth(next.month);
  }, [value]);

  const calendarCells = useMemo(
    () =>
      buildMonthCalendarGrid(
        viewYear,
        viewMonth,
        effectiveMinYmd,
        closedDates,
      ),
    [viewYear, viewMonth, effectiveMinYmd, closedDates],
  );

  const currentView = { year: viewYear, month: viewMonth };
  const canGoPrev = compareMonth(currentView, minMonth) > 0;

  function goPrevMonth() {
    if (!canGoPrev || disabled) return;
    const next = shiftMonth(viewYear, viewMonth, -1);
    setViewYear(next.year);
    setViewMonth(next.month);
  }

  function goNextMonth() {
    if (disabled) return;
    const next = shiftMonth(viewYear, viewMonth, 1);
    setViewYear(next.year);
    setViewMonth(next.month);
  }

  return (
    <div className={styles.root}>
      <div className={styles.header}>
        <button
          type="button"
          onClick={goPrevMonth}
          disabled={!canGoPrev || disabled}
          className={styles.navBtn}
          aria-label="前の月"
        >
          ◀
        </button>

        <div className={styles.title}>
          {formatMonthTitle(viewYear, viewMonth)}
        </div>

        <button
          type="button"
          onClick={goNextMonth}
          disabled={disabled}
          className={styles.navBtn}
          aria-label="次の月"
        >
          ▶
        </button>
      </div>

      <div className={styles.grid}>
        {getWeekdayLabels().map((label) => (
          <div key={label} className={styles.weekday}>
            {label}
          </div>
        ))}

        {calendarCells.map((cell, index) => {
          if (!cell) {
            return <div key={`empty-${index}`} className={styles.cellEmpty} />;
          }

          if (!cell.bookable) {
            return (
              <div key={cell.ymd} className={styles.cellEmpty} aria-hidden="true" />
            );
          }

          const active = value === cell.ymd;

          return (
            <button
              key={cell.ymd}
              type="button"
              onClick={() => !disabled && onChange(cell.ymd)}
              disabled={disabled}
              className={`${styles.dayBtn} ${active ? styles.dayBtnActive : ""}`}
            >
              {cell.day}
            </button>
          );
        })}
      </div>

      <p className={styles.note}>
        表示されている日のみ予約できます。毎週火曜日は定休日です。臨時休業日も表示されません。
      </p>
    </div>
  );
}
