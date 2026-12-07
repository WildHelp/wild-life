"""Staged boot transformation for XP550. Not wired into production assets."""

LEGACY_CAPS = "function caps(){let n=need(),a=Math.floor(n/4);return [a,n-2*a,a]}"
LEGACY_CALL = "let c=caps();for(let i=0;i<3;i++)"
BOOT_END = "s.specialAt=[25,25,25];s.v2=true}"

def once(source, old, new):
    if source.count(old) != 1:
        raise ValueError("Unexpected XP boot marker: " + old)
    return source.replace(old, new, 1)

def stage_boot(source):
    """Return candidate source only; caller must align all runtime consumers first."""
    source = once(source, LEGACY_CALL, "let c=legacyCaps550();for(let i=0;i<3;i++)")
    source = once(source, LEGACY_CAPS,
        LEGACY_CAPS.replace("function caps()", "function legacyCaps550()") +
        "function caps(){return caps550(need())}")
    source = once(source, BOOT_END, BOOT_END +
        "Object.assign(s,prepareXPBoot550(s,need()));")
    return source

# Load synchronously immediately before the main gameplay script, not after boot.
MAIN_SCRIPT = "<script>\nconst heroes="
XP_SCRIPT = '<script src="wild-xp550.js"></script>'

def stage_module_loading(source):
    if XP_SCRIPT in source or "wild-xp550.js" in source:
        raise ValueError("XP module already referenced")
    return once(source, MAIN_SCRIPT, XP_SCRIPT + "\n" + MAIN_SCRIPT)

RESET_MARKERS = (
    ("s.hero=null;s.caseLevel42=1;s.caseUsed42=0;s.level=1;s.xp=0;s.catXP=[0,0,0];", "s.hero=null;s.caseLevel42=1;s.caseUsed42=0;s.level=1;s.xp=0;s.catXP=[0,0,0,0,0];s.xpSchema550=1;"),
    ("else if(action==='level'){s.level++;s.xp=0;s.catXP=[0,0,0];}", "else if(action==='level'){s.level++;s.xp=0;s.catXP=[0,0,0,0,0];s.xpSchema550=1;s.caseLevel42=s.level;s.caseUsed42=0;}"),
    ("Object.assign(s,{hero:null,level:1,xp:0,catXP:[0,0,0],", "Object.assign(s,{hero:null,level:1,xp:0,catXP:[0,0,0,0,0],xpSchema550:1,"),
)

def stage_resets(source):
    """Stage explicit reset paths; legacy boot and answer transition handled separately."""
    for old, new in RESET_MARKERS:
        source = once(source, old, new)
    return source
