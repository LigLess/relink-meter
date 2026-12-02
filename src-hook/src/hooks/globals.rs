use std::ptr;
use std::sync::atomic::{AtomicPtr, AtomicU32, Ordering};

use anyhow::Context;

use crate::hooks::ffi::QuestState;
use crate::process::Process;

pub static QUEST_STATE_PTR: AtomicPtr<QuestState> = AtomicPtr::new(ptr::null_mut());
pub static PLAYER_DATA_OFFSET: AtomicU32 = AtomicU32::new(0);
pub static WEAPON_OFFSET: AtomicU32 = AtomicU32::new(0);
pub static OVERMASTERY_OFFSET: AtomicU32 = AtomicU32::new(0);
pub static SIGIL_OFFSET: AtomicU32 = AtomicU32::new(0);
pub static SBA_OFFSET: AtomicU32 = AtomicU32::new(0);

/// 각 오프셋을 따로 찾는다. 하나가 실패해도 나머지는 계속 진행한다.
/// 반환값: (플레이어 정보 오프셋을 모두 찾았는지, SBA 오프셋을 찾았는지, 실패 목록)
pub fn setup_globals(process: &Process) -> (bool, bool, Vec<String>) {
    let mut failed = Vec::new();

    let player_data_offset = process
        .search_slice::<u32>("3d b0 e0 7a 88 0f ? ? ? ? ? b8 b0 e0 7a 88 48 8d 8e '")
        .context("player_data_offset");
    let sigil_offset = process
        .search_slice::<u32>("8b 01 eb 02 31 c0 49 8b 8c 24 ' ? ? ? ? 89 81 ? ? ? ?")
        .context("sigil_offset");
    let weapon_offset = process
        .search_slice::<u8>("48 ? ? ' ? 48 ? ? ? 48 ? ? e8 ? ? ? ? 31 ?")
        .context("weapon_offset");
    let overmastery_offset = process
        .search_slice::<u32>("49 8D 8C 24 ' ? ? ? ? 48 8D 93 ? ? ? ? E8 ? ? ? ?")
        .context("overmastery_offset");
    let sba_offset = process
        .search_slice::<u32>("7E ? C5 FA 59 81 ? ? ? ? 48 81 C1 ' ? ? ? ? C5 F8 54 0D ? ? ? ?")
        .context("sba_offset");

    for (name, ok) in [
        ("player_data_offset", player_data_offset.is_ok()),
        ("sigil_offset", sigil_offset.is_ok()),
        ("weapon_offset", weapon_offset.is_ok()),
        ("overmastery_offset", overmastery_offset.is_ok()),
        ("sba_offset", sba_offset.is_ok()),
    ] {
        if !ok {
            failed.push(name.to_string());
        }
    }

    let player_ok = match (player_data_offset, sigil_offset, weapon_offset, overmastery_offset) {
        (Ok(player), Ok(sigil), Ok(weapon), Ok(overmastery)) => {
            PLAYER_DATA_OFFSET.store(player, Ordering::Relaxed);
            SIGIL_OFFSET.store(player + sigil, Ordering::Relaxed);
            WEAPON_OFFSET.store(player + weapon as u32, Ordering::Relaxed);
            OVERMASTERY_OFFSET.store(player + overmastery, Ordering::Relaxed);
            true
        }
        _ => false,
    };

    let sba_ok = match sba_offset {
        Ok(sba) => {
            SBA_OFFSET.store(sba, Ordering::Relaxed);
            true
        }
        Err(_) => false,
    };

    (player_ok, sba_ok, failed)
}
