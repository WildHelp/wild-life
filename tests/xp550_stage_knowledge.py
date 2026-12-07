"""Staged knowledge discipline XP paths. Candidate only; no runtime activation."""
from xp550_stage_boot import once

def stage_knowledge(source):
    changes = (
        ("function xpCap550(){return 25+Math.max(0,Math.floor((s.level-1)/5)*5)}",
         "function xpCap550(i){return caps()[i+3]}"),
        ("knowledge550().xp[i]} / ${xpCap550()} XP",
         "s.catXP[i+3]} / ${xpCap550(i)} XP"),
        ("bar54(knowledge550().xp[m],xpCap550())",
         "bar54(s.catXP[m+3],xpCap550(m))"),
        ("bar54(knowledge550().xp[i],xpCap550())",
         "bar54(s.catXP[i+3],xpCap550(i))"),
        ("k.xp[i]=Math.min(xpCap550(),k.xp[i]+gain);k.total[i]+=gain;k.correct[i]++;s.caseXP+=gain;let applied=applyCaseXP().total;",
         "let transition=resolveXPAnswer550(s,need(),r.mode,gain,boost4(5));Object.assign(s,transition.state);k.total[i]+=transition.applied;k.correct[i]++;"),
        ("r.gain=gain;r.feedback='✓ +'+gain+' XP · автоматично в прогрес: '+applied+' · резерв: '+s.caseXP;",
         "r.gain=transition.applied;r.feedback='✓ +'+transition.applied+' XP'+(transition.advanced?' • Новий рівень '+s.level+'! +'+transition.coins+' монет':'');"),
    )
    changes += (
        ("ДОДАТКОВИЙ РОЗВИТОК", "ОБОВ’ЯЗКОВІ ДИСЦИПЛІНИ"),
        ("Три основні шкали — рівень. Додатковий XP застосовується автоматично.", "Заповни всі п’ять шкал, щоб підвищити рівень."),
        ("${xpText550(i)} · авто XP", "${xpText550(i)}"),
    )
    for old, new in changes:
        source = once(source, old, new)
    return source
