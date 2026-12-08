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

KNOWLEDGE_MARKERS = (
    ("function xpCap550(){return 25+Math.max(0,Math.floor((s.level-1)/5)*5)}", "function xpCap550(i){return caps()[i+3]}"),
    ("function xpText550(i){return `${knowledge550().xp[i]} / ${xpCap550()} XP`}", "function xpText550(i){return `${s.catXP[i+3]} / ${xpCap550(i)} XP`}"),
    ("bar54(knowledge550().xp[m],xpCap550())", "bar54(s.catXP[m+3],xpCap550(m))"),
    ("bar54(knowledge550().xp[i],xpCap550())", "bar54(s.catXP[i+3],xpCap550(i))"),
    ("bar54(knowledge550().xp[j],xpCap550())", "bar54(s.catXP[j+3],xpCap550(j))"),
    ("${xpText550(i)} · авто XP</b>", "${xpText550(i)}</b>"),
    ("<b>+5 XP</b> · авто XP · серія", "<b>+5 XP</b> · серія"),
)

def stage_knowledge_progress(source):
    """Stage shared progress display; answer and limit handling must follow before activation."""
    for old, new in KNOWLEDGE_MARKERS:
        source = once(source, old, new)
    return source

# Direct knowledge XP uses the shared transition; preserve existing bonuses and stats.
KNOWLEDGE_ANSWER_MARKERS = (
    ("k.xp[i]=Math.min(xpCap550(),k.xp[i]+gain);k.total[i]+=gain;k.correct[i]++;s.caseXP+=gain;let applied=applyCaseXP().total;",
     "let transition=resolveXPAnswer550(s,need(),i+3,gain,boost4(5));Object.assign(s,transition.state);let applied=transition.applied;k.total[i]+=applied;k.correct[i]++;"),
    ("r.gain=gain;r.feedback='✓ +'+gain+' XP · автоматично в прогрес: '+applied+' · резерв: '+s.caseXP;",
     "r.gain=applied;r.feedback='✓ +'+applied+' XP'+(transition.advanced?' • Новий рівень '+s.level+'! +'+transition.coins+' монет':'');"),
)

def stage_knowledge_answer(source):
    """Candidate only; requires aligned reserve, UI and main answer paths."""
    for old, new in KNOWLEDGE_ANSWER_MARKERS:
        source = once(source, old, new)
    return source


# Primary answer candidate: shared transition and no duplicate legacy level payouts.
PRIMARY_ANSWER_MARKERS = (
    ("let earned=Math.min(remaining(mode),carry508(bonus508(rewards[mode]*(q.hard?5:1),0,2),'gain'+mode));s.catXP[mode]+=earned;s.xp=s.catXP.reduce((a,b)=>a+b,0);feedback='✓ Правильно! +'+earned+' XP';if(s.catXP.every((v,j)=>v===caps()[j])){s.level++;s.catXP=[0,0,0];s.xp=0;feedback+=' • Новий рівень '+s.level+'!'}", "let transition=resolveXPAnswer550(s,need(),mode,carry508(bonus508(rewards[mode]*(q.hard?5:1),0,2),'gain'+mode),boost4(5));Object.assign(s,transition.state);feedback='✓ Правильно! +'+transition.applied+' XP';if(transition.advanced)feedback+=' • Новий рівень '+s.level+'! +'+transition.coins+' монет';"),
    ("let loss=Math.min(s.catXP[mode],loss508(mode===1?3:1));s.catXP[mode]-=loss;s.xp=s.catXP.reduce((a,b)=>a+b,0);", "let transition=resolveXPAnswer550(s,need(),mode,-loss508(mode===1?3:1));Object.assign(s,transition.state);let loss=-transition.applied;"),
    ("rewards[mode]=base;if(s.level>level){", "rewards[mode]=base;if(s.level>level&&s.xpSchema550!==1){"),
    ("finally{rewards[mode]=base}if(s.level>lv){", "finally{rewards[mode]=base}if(s.level>lv&&s.xpSchema550!==1){"),
)

def stage_primary_answer(source):
    for old, new in PRIMARY_ANSWER_MARKERS:
        source = once(source, old, new)
    return source


# Apply after stage_knowledge_answer; completed tracks return to the discipline hub.
KNOWLEDGE_LIMIT_MARKERS = (
    ("function start550(i){closeGuide550();cancel550();", "function start550(i){if((i!==3&&i!==4)||!remaining(i))return;closeGuide550();cancel550();"),
    ("function next550(){if(page==='geo550')makeGeo550();else if(page==='memory550')makeMemory550()}", "function next550(){if(round550?.levelAdvanced550||(page==='geo550'&&!remaining(3))||(page==='memory550'&&!remaining(4))){go('quizhub544');return}if(page==='geo550')makeGeo550();else if(page==='memory550')makeMemory550()}"),
    ("r.gain=applied;r.feedback=", "r.levelAdvanced550=transition.advanced;r.gain=applied;r.feedback="),
    ("if(!r||r.phase!=='answer'||r.removed?.includes(j)||j<0||j>=r.opts.length)return;", "if(!r||r.phase!=='answer'||!remaining(r.mode)||r.removed?.includes(j)||j<0||j>=r.opts.length)return;"),
)

def stage_knowledge_limits(source):
    for old, new in KNOWLEDGE_LIMIT_MARKERS:
        source = once(source, old, new)
    return source


# Both knowledge disciplines have a base reward of 5 XP, hence the same base penalty as mathematics and logic.
def stage_knowledge_penalty(source):
    return once(source, "else{k.wrong[i]++;s.stats49.wrong++;r.feedback='✗ Правильна відповідь: '+r.correct;r.gain=0;sound520('bad')}", "else{k.wrong[i]++;s.stats49.wrong++;let penalty=resolveXPAnswer550(s,need(),i+3,-loss508(1));Object.assign(s,penalty.state);r.feedback='✗ −'+(-penalty.applied)+' XP · Правильна відповідь: '+r.correct;r.gain=0;sound520('bad')}")


# Record level coins earned through knowledge, matching the primary answer statistics wrapper.
def stage_knowledge_coin_stats(source):
    return once(source, "r.levelAdvanced550=transition.advanced;r.gain=applied;", "s.stats49.earned+=transition.coins;r.levelAdvanced550=transition.advanced;r.gain=applied;")


# Shared five-track reserve candidate; preserve the existing claim result shape.
RESERVE_MARKERS = (
    ("function applyCaseXP(){let parts=[0,0,0];s.caseXP=Math.max(0,Math.floor(Number(s.caseXP)||0));if(s.caseLevel42!==s.level){s.caseLevel42=s.level;s.caseUsed42=0}let budget=Math.max(0,Math.floor(need()/2)-(s.caseUsed42||0));const order=[0,1,1,2];let cursor=0;while(s.caseXP>0&&budget>0){let i=order[cursor++%4];if(remaining(i)>1){s.catXP[i]++;s.caseXP--;parts[i]++;budget--;s.caseUsed42++}else if(![0,1,2].some(j=>remaining(j)>1))break;}s.xp=s.catXP.reduce((a,b)=>a+b,0);return {parts,total:parts.reduce((a,b)=>a+b,0)}}", "function applyCaseXP(){let result=allocateReserve550(s,need());Object.assign(s,result.state);return {parts:result.parts,total:result.total}}"),
    ("![0,1,2].some(i=>remaining(i)>1)", "![0,1,2,3,4].some(i=>remaining(i)>1)"),
    ("[0,1,2].reduce((v,i)=>v+Math.max(0,remaining(i)-1),0)", "[0,1,2,3,4].reduce((v,i)=>v+Math.max(0,remaining(i)-1),0)"),
)

def stage_reserve(source):
    for old, new in RESERVE_MARKERS:
        source = once(source, old, new)
    return source


# General life-asset XP bonuses apply to all five disciplines; retain specialist equipment and fractional carry.
def stage_knowledge_asset_bonus(source):
    return once(source, "base*(1+lvl508(0)*.02)*(1+eqBonus510(i===0?7:10)/100)*multiplier550(r.mode)", "Math.round(base*(1+(boost4(0)+boost4(4))/100))*(1+lvl508(0)*.02)*(1+eqBonus510(i===0?7:10)/100)*multiplier550(r.mode)")


# Use an explicit track for fractional penalty reductions; preserve default primary behavior.
def stage_penalty_track(source):
    return once(source, "function loss508(n){return n-Math.min(n,carry508(n*lvl508(1)*.05,'loss'+mode))}", "function loss508(n,track=mode){return n-Math.min(n,carry508(n*lvl508(1)*.05,'loss'+track))}")


def stage_knowledge_penalty_track(source):
    return once(source, "resolveXPAnswer550(s,need(),i+3,-loss508(1))", "resolveXPAnswer550(s,need(),i+3,-loss508(1,i+3))")


# Paid premium tiers are projected only into quiz eligibility and use limits.
# Inventory, shop, resale and saves continue to see the actual local bag.
def stage_paid_premium(source):
    render_start = 'const oldRender=render;'
    render_end = 'function buy(i){'
    i = source.index(render_start)
    j = source.index(render_end, i)
    fragment = source[i:j]
    quiz = fragment.index("if(page==='quiz'){let sec=a.querySelector('section');")
    prefix, suffix = fragment[:quiz], fragment[quiz:]
    if suffix.count('s.bag[i]') != 5:
        raise ValueError("Unexpected premium quiz tier markers: " + str(suffix.count("s.bag[i]")))
    suffix = suffix.replace('s.bag[i]', 'effectivePremiumTier550(i)')
    source = source[:i] + prefix + suffix + source[j:]
    # The final 5.4 renderer supersedes oldRender; use the same effective tier
    # for its actual illustrated quiz item buttons and the existing useItem.
    source = once(source, 'uses504(s.bag[j])-s.usedLevel[j]', 'uses504(effectivePremiumTier550(j))-s.usedLevel[j]')
    source = once(source, '!eligible||!s.bag[j]||count<=0', '!eligible||!effectivePremiumTier550(j)||count<=0')
    old = 'function useItem(i){if(locked||q.hard||usedItem||!remaining(mode)||!s.bag[i]||s.usedLevel[i]>=uses504(s.bag[i])'
    new = 'function useItem(i){if(locked||q.hard||usedItem||!remaining(mode)||!effectivePremiumTier550(i)||s.usedLevel[i]>=uses504(effectivePremiumTier550(i))'
    source = once(source, old, new)
    helper = """function effectivePremiumTier550(i){let local=s.bag[i]||0;try{if(typeof window.wildPaidPremiumTier550==='function')return window.wildPaidPremiumTier550(i,local)}catch(_){}return local}"""
    return once(source, 'function useItem(i){', helper+'\nfunction useItem(i){')

def stage_gameplay_pair(main, knowledge):
    """Compose current gameplay candidates together; UI and restore activation remain separate."""
    from xp550_stage_knowledge import stage_all_knowledge, stage_knowledge_help, stage_knowledge_stats_ui, stage_knowledge_hub_completion
    main = stage_penalty_track(stage_reserve(stage_primary_answer(stage_resets(stage_boot(main)))))
    knowledge = stage_knowledge_hub_completion(stage_knowledge_stats_ui(stage_knowledge_help(stage_knowledge_penalty_track(stage_all_knowledge(knowledge)))))
    return stage_paid_premium(main), knowledge
