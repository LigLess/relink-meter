import { invoke } from "@tauri-apps/api";
import { appWindow } from "@tauri-apps/api/window";
import { t } from "i18next";
import { useEffect, useMemo, useState } from "react";
import { Toaster } from "react-hot-toast";
import { useShallow } from "zustand/react/shallow";

import "@/i18n";
import { EngineStatus, OverlayView } from "@/overlay/OverlayView";
import { useDpsHistory } from "@/overlay/useDpsHistory";
import { useMeterSettingsStore } from "@/stores/useMeterSettingsStore";
import { CharacterType } from "@/types";
import { exportScreenshotToClipboard, exportSimpleEncounterToClipboard, getSkillName } from "@/utils";

import useMeter from "./useMeter";

const characterName = (type: CharacterType) => {
  if (typeof type !== "string") return t("ui.unknown");
  const name = t(`characters:${type}`, { defaultValue: "" }) || t(`ui:characters.${type}`, { defaultValue: "" });
  return name || type;
};

export const Meter = () => {
  const { encounterState, partyData, lastPartyData, elapsedTime, sortType, sortDirection, transparency } = useMeter();
  const history = useDpsHistory(encounterState);

  // 엔진(게임 연결) 상태를 1초마다 확인한다.
  const [engine, setEngine] = useState<EngineStatus | null>(null);
  useEffect(() => {
    let alive = true;
    const poll = () =>
      invoke<EngineStatus>("get_hook_status")
        .then((st) => alive && setEngine(st))
        .catch(() => {});
    poll();
    const id = setInterval(poll, 1000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);

  const settings = useMeterSettingsStore(
    useShallow((s) => ({
      c1: s.color_1,
      c2: s.color_2,
      c3: s.color_3,
      c4: s.color_4,
      showDisplayNames: s.show_display_names,
      streamerMode: s.streamer_mode,
    }))
  );
  const colors = useMemo(
    () => [settings.c1, settings.c2, settings.c3, settings.c4, "#6C757D", "#495057", "#868E96", "#343A40"],
    [settings.c1, settings.c2, settings.c3, settings.c4]
  );

  const shownParty = encounterState.status === "Stopped" ? lastPartyData : partyData;

  return (
    <>
      <OverlayView
        engine={engine}
        encounterState={encounterState}
        partyData={shownParty}
        elapsedMs={elapsedTime}
        history={history}
        transparency={transparency}
        colors={colors}
        showDisplayNames={settings.showDisplayNames}
        streamerMode={settings.streamerMode}
        characterName={characterName}
        skillName={getSkillName}
        actions={{
          onPin: () => invoke("toggle_always_on_top"),
          onMinimize: () => appWindow.minimize(),
          onScreenshot: () => exportScreenshotToClipboard(".rm", "#ffffff"),
          onCopy: () => exportSimpleEncounterToClipboard(sortType, sortDirection, encounterState, shownParty),
        }}
      />
      <Toaster
        position="bottom-center"
        toastOptions={{
          style: {
            borderRadius: "8px",
            backgroundColor: "#15171a",
            color: "#fff",
            fontSize: "12px",
          },
        }}
      />
    </>
  );
};
