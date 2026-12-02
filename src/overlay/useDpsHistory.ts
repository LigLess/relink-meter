import { useEffect, useRef, useState } from "react";

import { EncounterState } from "@/types";

/** 샘플 간격 (ms) */
const SAMPLE_MS = 1000;
/** 순간 DPS를 계산할 때 쓰는 구간 (샘플 개수 = 초) */
const WINDOW = 3;
/** 그래프에 남길 최대 점 개수 (= 최근 60초) */
const MAX_POINTS = 60;

export type DpsHistory = Record<number, number[]>;

/**
 * 플레이어별 "최근 몇 초 동안의 DPS" 흐름을 기록한다.
 * 엔진은 누적 데미지만 보내 주므로, 1초마다 누적값을 찍어 두고
 * 3초 구간의 증가량으로 순간 DPS를 계산한다.
 */
export function useDpsHistory(encounterState: EncounterState): DpsHistory {
  const stateRef = useRef(encounterState);
  stateRef.current = encounterState;

  const samplesRef = useRef<Map<number, number[]>>(new Map());
  const startRef = useRef<number>(encounterState.startTime);
  const [history, setHistory] = useState<DpsHistory>({});

  // 새 전투가 시작되거나 대기 상태로 돌아가면 기록을 비운다.
  useEffect(() => {
    if (encounterState.status === "Waiting" || encounterState.startTime !== startRef.current) {
      startRef.current = encounterState.startTime;
      samplesRef.current = new Map();
      setHistory({});
    }
  }, [encounterState.status, encounterState.startTime]);

  useEffect(() => {
    const timer = setInterval(() => {
      const state = stateRef.current;
      if (state.status !== "InProgress") return;

      const samples = samplesRef.current;
      const next: DpsHistory = {};

      Object.values(state.party).forEach((player) => {
        const arr = samples.get(player.index) ?? [];
        arr.push(player.totalDamage);
        if (arr.length > MAX_POINTS + WINDOW) arr.splice(0, arr.length - (MAX_POINTS + WINDOW));
        samples.set(player.index, arr);

        const series: number[] = [];
        for (let i = 1; i < arr.length; i++) {
          const from = Math.max(0, i - WINDOW);
          const seconds = ((i - from) * SAMPLE_MS) / 1000;
          series.push(Math.max(0, (arr[i] - arr[from]) / seconds));
        }
        next[player.index] = series.slice(-MAX_POINTS);
      });

      setHistory(next);
    }, SAMPLE_MS);

    return () => clearInterval(timer);
  }, []);

  return history;
}
