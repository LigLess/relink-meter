use anyhow::Result;
use death::OnDeathHook;

use crate::{event, process::Process};

use self::{
    area::OnAreaEnterHook,
    damage::{OnProcessDamageHook, OnProcessDotHook},
    player::OnLoadPlayerHook,
    quest::{OnLoadQuestHook, OnQuestCompleteHook},
    sba::{
        OnAttemptSBAHook, OnCheckSBACollisionHook, OnContinueSBAChainHook, OnHandleSBAUpdateHook,
        OnRemoteSBAUpdateHook,
    },
};

mod area;
mod damage;
mod death;
mod ffi;
mod globals;
mod player;
pub mod probe;
mod quest;
mod sba;

type GetEntityHashID0x58 = unsafe extern "system" fn(*const usize, *const u32) -> *const usize;

/// 훅을 하나씩 설치한다. 게임 업데이트로 일부 패턴을 못 찾아도
/// 나머지(특히 데미지 수집)는 계속 동작하도록 실패를 모아서 기록만 한다.
/// true면 게임에 다른 훅을 설치하지 않고 탐지용 훅만 설치한다.
const PROBE_MODE: bool = true;

pub fn setup_hooks(tx: event::Tx) -> Result<()> {
    let process = Process::with_name("granblue_fantasy_relink.exe")?;

    // 탐지 모드: 2.x 게임 구조를 분석하는 동안은 데미지 함수 한 곳만 관찰한다.
    if PROBE_MODE {
        log::info!("probe mode: only the damage function is observed");
        return probe::setup(&process);
    }

    let (player_ok, sba_ok, mut failed) = globals::setup_globals(&process);
    let mut ok: Vec<&str> = Vec::new();

    macro_rules! try_hook {
        ($name:expr, $e:expr) => {
            match $e {
                Ok(_) => ok.push($name),
                Err(err) => {
                    log::warn!("hook {} failed: {:?}", $name, err);
                    failed.push($name.to_string());
                }
            }
        };
    }

    /* Damage Events */
    try_hook!("damage", OnProcessDamageHook::new(tx.clone()).setup(&process));
    try_hook!("dot", OnProcessDotHook::new(tx.clone()).setup(&process));
    try_hook!("death", OnDeathHook::new(tx.clone()).setup(&process));

    /* Player Data (오프셋을 다 찾았을 때만: 잘못된 오프셋으로 메모리를 읽지 않도록) */
    if player_ok {
        try_hook!("player", OnLoadPlayerHook::new(tx.clone()).setup(&process));
    } else {
        failed.push("player(skipped)".to_string());
    }

    /* Quest + Area Tracking */
    try_hook!("area", OnAreaEnterHook::new(tx.clone()).setup(&process));
    try_hook!("quest_load", OnLoadQuestHook::new().setup(&process));
    try_hook!("quest_complete", OnQuestCompleteHook::new(tx.clone()).setup(&process));

    /* SBA */
    if sba_ok {
        try_hook!("sba_update", OnHandleSBAUpdateHook::new(tx.clone()).setup(&process));
        try_hook!("sba_remote", OnRemoteSBAUpdateHook::new(tx.clone()).setup(&process));
        try_hook!("sba_attempt", OnAttemptSBAHook::new(tx.clone()).setup(&process));
        try_hook!("sba_collision", OnCheckSBACollisionHook::new(tx.clone()).setup(&process));
        try_hook!("sba_chain", OnContinueSBAChainHook::new(tx.clone()).setup(&process));
    } else {
        failed.push("sba(skipped)".to_string());
    }

    log::info!("Hooks summary: ok=[{}] failed=[{}]", ok.join(","), failed.join(","));

    if ok.contains(&"damage") {
        Ok(())
    } else {
        Err(anyhow::anyhow!("damage hook not available (failed: {})", failed.join(",")))
    }
}

#[inline(always)]
pub unsafe fn v_func<T: Sized>(ptr: *const usize, offset: usize) -> T {
    ((ptr.read() as *const usize).byte_add(offset) as *const T).read()
}

#[inline(always)]
pub fn actor_type_id(actor_ptr: *const usize) -> u32 {
    let mut type_id: u32 = 0;

    unsafe {
        v_func::<GetEntityHashID0x58>(actor_ptr, 0x58)(actor_ptr, &mut type_id as *mut u32);
    }

    type_id
}

#[inline(always)]
pub fn actor_idx(actor_ptr: *const usize) -> u32 {
    unsafe { (actor_ptr.byte_add(0x170) as *const u32).read() }
}

// Returns the parent entity of the source entity if necessary.
#[inline(always)]
pub fn get_source_parent(source_type_id: u32, source: *const usize) -> Option<(u32, u32)> {
    match source_type_id {
        // Pl0700Ghost -> Pl0700
        0x2AF678E8 => {
            let parent_instance = parent_specified_instance_at(source, 0xE48)?;

            Some((actor_type_id(parent_instance), actor_idx(parent_instance)))
        }
        // Pl0700GhostSatellite -> Pl0700
        0x8364C8BC => {
            let parent_instance = parent_specified_instance_at(source, 0x508)?;

            Some((actor_type_id(parent_instance), actor_idx(parent_instance)))
        }
        // Wp1890: Cagliostro's Ouroboros Dragon Sled -> Pl1800
        0xC9F45042 => {
            let parent_instance = parent_specified_instance_at(source, 0x578)?;
            Some((actor_type_id(parent_instance), actor_idx(parent_instance)))
        }
        // Pl2000: Id's Dragon Form -> Pl1900
        0xF5755C0E => {
            let parent_instance = parent_specified_instance_at(source, 0xD488)?;
            Some((actor_type_id(parent_instance), actor_idx(parent_instance)))
        }
        // Wp2290: Seofon's Avatar
        0x5B1AB457 => {
            let parent_instance = parent_specified_instance_at(source, 0x500)?;
            Some((actor_type_id(parent_instance), actor_idx(parent_instance)))
        }
        // Pl0600PlantRose
        0x69C0CA71 => {
            let parent_instance = parent_specified_instance_at(source, 0x7E0)?;
            Some((actor_type_id(parent_instance), actor_idx(parent_instance)))
        }
        _ => None,
    }
}

// Returns the specified instance of the parent entity.
// ptr+offset: Entity
// *(ptr+offset) + 0x70: m_pSpecifiedInstance (Pl0700, Pl1200, etc.)
#[inline(always)]
fn parent_specified_instance_at(actor_ptr: *const usize, offset: usize) -> Option<*const usize> {
    unsafe {
        let info = (actor_ptr.byte_add(offset) as *const *const *const usize).read_unaligned();

        if info.is_null() {
            return None;
        }

        Some(info.byte_add(0x70).read())
    }
}
