//! 탐지용 훅: 데미지 처리 함수 한 곳에만 붙어서, 두 번째 인자(데미지 정보 구조체)를
//! 원본 함수가 끝난 뒤 그대로 기록 파일에 남긴다. 다른 포인터는 따라가지 않는다.

use std::sync::atomic::{AtomicU32, Ordering};

use anyhow::Result;
use retour::static_detour;

use crate::process::Process;

type DamageFn = unsafe extern "system" fn(*const usize, *const usize, *const usize, u8) -> usize;

static_detour! {
    static ProbeDamage: unsafe extern "system" fn(*const usize, *const usize, *const usize, u8) -> usize;
}

static COUNT: AtomicU32 = AtomicU32::new(0);
const MAX_SAMPLES: u32 = 80;
const DUMP_LEN: usize = 0x300;

pub const DAMAGE_SIG: &str = "e8 $ { ' } 66 83 bc 24 ? ? ? ? ?";

pub fn setup(process: &Process) -> Result<()> {
    let addr = process.search_address(DAMAGE_SIG)?;
    log::info!(
        "probe: damage fn rva={:#x}",
        addr.wrapping_sub(process.base_address)
    );

    unsafe {
        let func: DamageFn = std::mem::transmute(addr);
        ProbeDamage.initialize(func, |a1, a2, a3, a4| run(a1, a2, a3, a4))?;
        ProbeDamage.enable()?;
    }

    log::info!("probe: enabled");
    Ok(())
}

fn hexdump(bytes: &[u8]) -> String {
    let mut out = String::with_capacity(bytes.len() * 3);
    for (row, chunk) in bytes.chunks(16).enumerate() {
        out.push_str(&format!("  {:03x}:", row * 16));
        for b in chunk {
            out.push_str(&format!(" {:02x}", b));
        }
        out.push('\n');
    }
    out
}

fn run(a1: *const usize, a2: *const usize, a3: *const usize, a4: u8) -> usize {
    let ret = unsafe { ProbeDamage.call(a1, a2, a3, a4) };

    let n = COUNT.fetch_add(1, Ordering::Relaxed);
    if n < MAX_SAMPLES && !a2.is_null() {
        // a2는 호출한 쪽 스택에 있는 구조체라 앞쪽 0x300바이트는 읽어도 안전하다.
        let bytes = unsafe { std::slice::from_raw_parts(a2 as *const u8, DUMP_LEN) };
        log::info!(
            "probe #{} ret={:#x} a3={:p} a4={}\n{}",
            n,
            ret,
            a3,
            a4,
            hexdump(bytes)
        );
    } else if n == MAX_SAMPLES {
        log::info!("probe: sample limit reached");
    }

    ret
}
