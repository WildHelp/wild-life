from xp550_stage_boot import stage_reserve, RESERVE_MARKERS
import unittest
from pathlib import Path
from xp550_stage_boot import stage_boot, LEGACY_CALL, LEGACY_CAPS, BOOT_END, stage_module_loading, MAIN_SCRIPT, XP_SCRIPT, stage_resets, RESET_MARKERS, stage_knowledge_progress, KNOWLEDGE_MARKERS, stage_knowledge_answer, KNOWLEDGE_ANSWER_MARKERS

from xp550_stage_knowledge import stage_knowledge, stage_all_knowledge
from xp550_stage_boot import stage_knowledge_penalty, stage_knowledge_coin_stats
from xp550_stage_boot import stage_primary_answer, PRIMARY_ANSWER_MARKERS, stage_knowledge_limits, KNOWLEDGE_LIMIT_MARKERS

class BootStageTests(unittest.TestCase):
    def test_actual_source(self):
        source = (Path(__file__).resolve().parents[1] / "wild-life.html").read_text(encoding="utf-8")
        candidate = stage_boot(source)
        self.assertIn("let c=legacyCaps550();for(let i=0;i<3;i++)", candidate)
        self.assertIn("function caps(){return caps550(need())}", candidate)
        self.assertIn(BOOT_END + "Object.assign(s,prepareXPBoot550(s,need()));", candidate)
        self.assertLess(candidate.index("let c=legacyCaps550();"), candidate.index("Object.assign(s,prepareXPBoot550"))
        self.assertNotEqual(source, candidate)
        with self.assertRaises(ValueError):
            stage_boot(candidate)

    def test_module_loading(self):
        source = (Path(__file__).resolve().parents[1] / "wild-life.html").read_text(encoding="utf-8")
        candidate = stage_module_loading(stage_boot(source))
        self.assertEqual(candidate.count(XP_SCRIPT), 1)
        self.assertIn(XP_SCRIPT + "\n" + MAIN_SCRIPT, candidate)
        self.assertLess(candidate.index(XP_SCRIPT), candidate.index("Object.assign(s,prepareXPBoot550"))
        with self.assertRaises(ValueError):
            stage_module_loading(candidate)
        with self.assertRaises(ValueError):
            stage_module_loading("")
        with self.assertRaises(ValueError):
            stage_module_loading(MAIN_SCRIPT + MAIN_SCRIPT)

    def test_reset_paths(self):
        source = (Path(__file__).resolve().parents[1] / "wild-life.html").read_text(encoding="utf-8")
        candidate = stage_resets(source)
        for old, new in RESET_MARKERS:
            self.assertNotIn(old, candidate)
            self.assertEqual(candidate.count(new), 1)
        with self.assertRaises(ValueError):
            stage_resets(candidate)
        fixture = "\n".join(old for old, new in RESET_MARKERS)
        for old, new in RESET_MARKERS:
            with self.assertRaises(ValueError):
                stage_resets(fixture.replace(old, ""))
            with self.assertRaises(ValueError):
                stage_resets(fixture + "\n" + old)

    def test_knowledge_progress(self):
        source = (Path(__file__).resolve().parents[1] / "knowledge550.js").read_text(encoding="utf-8")
        candidate = stage_knowledge_progress(source)
        for old, new in KNOWLEDGE_MARKERS:
            self.assertNotIn(old, candidate)
            if new:
                self.assertIn(new, candidate)
        with self.assertRaises(ValueError):
            stage_knowledge_progress(candidate)

    def test_knowledge_answer(self):
        source = (Path(__file__).resolve().parents[1] / "knowledge550.js").read_text(encoding="utf-8")
        candidate = stage_knowledge_answer(stage_knowledge_progress(source))
        for old, new in KNOWLEDGE_ANSWER_MARKERS:
            self.assertNotIn(old, candidate)
            self.assertEqual(candidate.count(new), 1)
        self.assertIn("resolveXPAnswer550(s,need(),i+3,gain,boost4(5))", candidate)
        self.assertIn("consumeXp550(r.mode)", candidate)
        self.assertIn("streakResult550(ok,prior)", candidate)
        with self.assertRaises(ValueError):
            stage_knowledge_answer(candidate)
        fixture = "\n".join(old for old, new in KNOWLEDGE_ANSWER_MARKERS)
        for old, new in KNOWLEDGE_ANSWER_MARKERS:
            with self.assertRaises(ValueError):
                stage_knowledge_answer(fixture.replace(old, ""))
            with self.assertRaises(ValueError):
                stage_knowledge_answer(fixture + "\n" + old)

    def test_unified_knowledge(self):
        source = (Path(__file__).resolve().parents[1] / "knowledge550.js").read_text(encoding="utf-8")
        candidate = stage_knowledge(source)
        self.assertIn("resolveXPAnswer550(s,need(),i+3,gain,boost4(5))", candidate)
        self.assertNotIn("ДОДАТКОВИЙ РОЗВИТОК", candidate)
        self.assertNotIn("ОБОВ’ЯЗКОВІ ДИСЦИПЛІНИ", candidate)
        self.assertNotIn('<div class="extraLabel550">', candidate)
        self.assertNotIn('<div class="extraDivider551">', candidate)
        with self.assertRaises(ValueError):
            stage_knowledge(candidate)

    def test_primary_answer(self):
        source = (Path(__file__).resolve().parents[1] / "wild-life.html").read_text(encoding="utf-8")
        candidate = stage_primary_answer(stage_resets(stage_boot(source)))
        for old, new in PRIMARY_ANSWER_MARKERS:
            self.assertNotIn(old, candidate)
            self.assertEqual(candidate.count(new), 1)
        self.assertIn("resolveXPAnswer550(s,need(),mode,carry508", candidate)
        self.assertIn("resolveXPAnswer550(s,need(),mode,-loss508", candidate)
        self.assertIn("s.counts[mode]++", candidate)
        self.assertIn("if(double)rewards[mode]*=2", candidate)
        self.assertIn("s.level>level&&s.xpSchema550!==1", candidate)
        self.assertIn("s.level>lv&&s.xpSchema550!==1", candidate)
        with self.assertRaises(ValueError):
            stage_primary_answer(candidate)
        fixture = "\n".join(old for old, new in PRIMARY_ANSWER_MARKERS)
        for old, new in PRIMARY_ANSWER_MARKERS:
            with self.assertRaises(ValueError):
                stage_primary_answer(fixture.replace(old, ""))
            with self.assertRaises(ValueError):
                stage_primary_answer(fixture + "\n" + old)

    def test_knowledge_limits(self):
        source = (Path(__file__).resolve().parents[1] / "knowledge550.js").read_text(encoding="utf-8")
        staged = stage_knowledge(source)
        candidate = stage_knowledge_limits(staged)
        for old, new in KNOWLEDGE_LIMIT_MARKERS:
            self.assertEqual(candidate.count(new), 1)
        self.assertIn("!remaining(i)", candidate)
        self.assertIn("!remaining(r.mode)", candidate)
        self.assertIn("round550?.levelAdvanced550", candidate)
        self.assertIn("r.levelAdvanced550=transition.advanced", candidate)
        self.assertIn("go('quizhub544');return", candidate)
        self.assertIn("r.phase==='result')next550()", candidate)
        with self.assertRaises(ValueError):
            stage_knowledge_limits(candidate)
        fixture = "\n".join(old for old, new in KNOWLEDGE_LIMIT_MARKERS)
        for old, new in KNOWLEDGE_LIMIT_MARKERS:
            with self.assertRaises(ValueError):
                stage_knowledge_limits(fixture.replace(old, ""))
            with self.assertRaises(ValueError):
                stage_knowledge_limits(fixture + "\n" + old)

    def test_knowledge_penalty(self):
        source = (Path(__file__).resolve().parents[1] / "knowledge550.js").read_text(encoding="utf-8")
        staged = stage_knowledge_limits(stage_knowledge(source))
        candidate = stage_knowledge_penalty(staged)
        self.assertEqual(candidate.count("resolveXPAnswer550(s,need(),i+3,-loss508(1))"), 1)
        self.assertIn("Object.assign(s,penalty.state)", candidate)
        self.assertIn("(-penalty.applied)", candidate)
        self.assertIn("k.wrong[i]++;s.stats49.wrong++", candidate)
        self.assertIn("streakResult550(ok,prior)", candidate)
        self.assertIn("consumeXp550(r.mode)", candidate)
        with self.assertRaises(ValueError):
            stage_knowledge_penalty(candidate)
        with self.assertRaises(ValueError):
            stage_knowledge_penalty("")
        with self.assertRaises(ValueError):
            stage_knowledge_penalty(staged + staged)

    def test_knowledge_coin_stats(self):
        source = (Path(__file__).resolve().parents[1] / "knowledge550.js").read_text(encoding="utf-8")
        staged = stage_knowledge_penalty(stage_knowledge_limits(stage_knowledge(source)))
        candidate = stage_knowledge_coin_stats(staged)
        self.assertEqual(candidate.count("s.stats49.earned+=transition.coins;"), 1)
        self.assertIn("consumeXp550(r.mode);s.stats49.earned+=transition.coins;", candidate)
        self.assertIn("streakResult550(ok,prior)", candidate)
        with self.assertRaises(ValueError):
            stage_knowledge_coin_stats("")
        with self.assertRaises(ValueError):
            stage_knowledge_coin_stats(staged + staged)

    def test_all_knowledge(self):
        source = (Path(__file__).resolve().parents[1] / "knowledge550.js").read_text(encoding="utf-8")
        candidate = stage_all_knowledge(source)
        from xp550_stage_boot import stage_knowledge_asset_bonus
        self.assertEqual(candidate, stage_knowledge_asset_bonus(stage_knowledge_coin_stats(stage_knowledge_penalty(stage_knowledge_limits(stage_knowledge(source))))))
        self.assertEqual(candidate.count("s.stats49.earned+=transition.coins;"), 1)
        self.assertIn("resolveXPAnswer550(s,need(),i+3,-loss508(1))", candidate)
        self.assertIn("round550?.levelAdvanced550", candidate)
        self.assertNotIn("авто XP", candidate)
        with self.assertRaises(ValueError):
            stage_all_knowledge(candidate)

    def test_reserve_integration(self):
        source = (Path(__file__).resolve().parents[1] / "wild-life.html").read_text(encoding="utf-8")
        staged = stage_primary_answer(stage_resets(stage_boot(source)))
        candidate = stage_reserve(staged)
        for old, new in RESERVE_MARKERS:
            self.assertEqual(candidate.count(new), 1)
        self.assertIn("allocateReserve550(s,need())", candidate)
        self.assertIn("Object.assign(s,result.state);return {parts:result.parts,total:result.total}", candidate)
        self.assertIn("![0,1,2,3,4].some(i=>remaining(i)>1)", candidate)
        self.assertIn("[0,1,2,3,4].reduce((v,i)=>v+Math.max(0,remaining(i)-1),0)", candidate)
        with self.assertRaises(ValueError):
            stage_reserve(candidate)
        fixture = "\n".join(old for old, new in RESERVE_MARKERS)
        for old, new in RESERVE_MARKERS:
            with self.assertRaises(ValueError):
                stage_reserve(fixture.replace(old, ""))
            with self.assertRaises(ValueError):
                stage_reserve(fixture + "\n" + old)

    def test_reserve_consumers(self):
        root = Path(__file__).resolve().parents[1]
        html = (root / "wild-life.html").read_text(encoding="utf-8")
        knowledge = (root / "knowledge550.js").read_text(encoding="utf-8")
        main = stage_reserve(stage_primary_answer(stage_resets(stage_boot(html))))
        extra = stage_all_knowledge(knowledge)
        self.assertIn("sync41();applyCaseXP();", main)
        self.assertIn("s.caseXP+=stepXP508(g[1]);applyCaseXP()", main)
        self.assertIn("applyCaseXP();s.pending511=null", main)
        self.assertIn("function claim42(){let result=applyCaseXP();save();render()}", main)
        self.assertIn("let r=applyCaseXP();if(r.total)save()", extra)
        self.assertNotIn("s.caseXP+=gain;let applied=applyCaseXP().total", extra)
        self.assertEqual(main.count("function applyCaseXP(){"), 1)

    def test_knowledge_asset_bonus(self):
        from xp550_stage_boot import stage_knowledge_asset_bonus
        source = (Path(__file__).resolve().parents[1] / "knowledge550.js").read_text(encoding="utf-8")
        staged = stage_knowledge_coin_stats(stage_knowledge_penalty(stage_knowledge_limits(stage_knowledge(source))))
        candidate = stage_knowledge_asset_bonus(staged)
        self.assertEqual(candidate, stage_all_knowledge(source))
        formula = "Math.round(base*(1+(boost4(0)+boost4(4))/100))*(1+lvl508(0)*.02)*(1+eqBonus510(i===0?7:10)/100)*multiplier550(r.mode)"
        self.assertEqual(candidate.count(formula), 1)
        self.assertIn("let total=v+k.frac[i],gain=Math.floor(total+1e-8);k.frac[i]=total-gain", candidate)
        self.assertIn("consumeXp550(r.mode)", candidate)
        self.assertIn("streakResult550(ok,prior)", candidate)
        self.assertIn("resolveXPAnswer550(s,need(),i+3,gain,boost4(5))", candidate)
        self.assertIn("resolveXPAnswer550(s,need(),i+3,-loss508(1))", candidate)
        for invalid in ("", staged + staged, candidate):
            with self.assertRaises(ValueError):
                stage_knowledge_asset_bonus(invalid)

    def test_knowledge_asset_bonus_numeric(self):
        import subprocess
        import json
        from xp550_stage_boot import stage_knowledge_asset_bonus
        source = (Path(__file__).resolve().parents[1] / "knowledge550.js").read_text(encoding="utf-8")
        candidate = stage_knowledge_asset_bonus(source)
        expression = candidate.split("if(ok){let v=", 1)[1].split(";r.base=base", 1)[0]
        script = """
const assert=require('node:assert/strict');
const calc=new Function('base','boost4','lvl508','eqBonus510','i','multiplier550','r','return '+process.argv[1]);
let count=0;
for(const i of [0,1]) for(const a of [0,5,10,20]) for(const b of [0,10,25]) for(const ability of [0,5]) for(const equip of [0,20]) for(const mult of [1,2,3]){
 const actual=calc(5,j=>j===0?a:b,()=>ability,j=>{assert.equal(j,i===0?7:10);return equip},i,m=>{assert.equal(m,i+3);return mult},{mode:i+3});
 const expected=Math.floor(5*(100+a+b)/100+0.5)*(1+ability/50)*(1+equip/100)*mult;
 assert.ok(Math.abs(actual-expected)<1e-9);
 count++;
}
assert.equal(count,288);
"""
        subprocess.run(["node", "-e", script, expression], check=True)

    def test_independent_penalty_tracks(self):
        import subprocess
        from xp550_stage_boot import stage_penalty_track, stage_knowledge_penalty_track
        root = Path(__file__).resolve().parents[1]
        html = (root / "wild-life.html").read_text(encoding="utf-8")
        candidate = stage_penalty_track(html)
        helper = "function loss508" + candidate.split("function loss508", 1)[1].split("\n", 1)[0]
        extra = stage_knowledge_penalty_track(stage_all_knowledge((root / "knowledge550.js").read_text(encoding="utf-8")))
        self.assertIn("resolveXPAnswer550(s,need(),i+3,-loss508(1,i+3))", extra)
        self.assertNotIn("resolveXPAnswer550(s,need(),i+3,-loss508(1))", extra)
        script = """
const assert=require('node:assert/strict');
let mode=1;
const fractions={};
const lvl508=()=>10;
function carry508(n,key){const v=n+(fractions[key]||0), whole=Math.floor(v+1e-8);fractions[key]=Math.max(0,v-whole);return whole}
const loss=eval('('+process.argv[1]+')');
for(const track of [0,1,2,3,4]) assert.equal(loss(1,track),1);
for(const track of [4,3,2,1,0]) assert.equal(loss(1,track),0);
assert.equal(loss(3),2);
assert.equal(loss(3),1);
assert.equal(fractions.loss3,0);
assert.equal(fractions.loss4,0);
"""
        subprocess.run(["node", "-e", script, helper], check=True)
        for invalid in ("", candidate, html+html):
            with self.assertRaises(ValueError):
                stage_penalty_track(invalid)
        with self.assertRaises(ValueError):
            stage_knowledge_penalty_track(extra)

    def test_gameplay_pair(self):
        from xp550_stage_boot import stage_gameplay_pair
        root = Path(__file__).resolve().parents[1]
        main = (root / "wild-life.html").read_text(encoding="utf-8")
        knowledge = (root / "knowledge550.js").read_text(encoding="utf-8")
        staged_main, staged_knowledge = stage_gameplay_pair(main, knowledge)
        self.assertEqual(staged_main.count("function loss508(n,track=mode)"), 1)
        self.assertIn("allocateReserve550(s,need())", staged_main)
        self.assertIn("prepareXPBoot550(s,need())", staged_main)
        self.assertIn("uses504(effectivePremiumTier550(j))-s.usedLevel[j]", staged_main)
        self.assertIn("!eligible||!effectivePremiumTier550(j)||count<=0", staged_main)
        self.assertIn("!effectivePremiumTier550(i)||s.usedLevel[i]>=uses504(effectivePremiumTier550(i))", staged_main)
        self.assertIn("function buy(i){if(s.coins<items[i][2]||s.bag[i]>0)", staged_main)
        self.assertNotIn("function buy(i){if(s.coins<items[i][2]||effectivePremiumTier550(i)>0)", staged_main)
        self.assertEqual(staged_knowledge.count("resolveXPAnswer550(s,need(),i+3,-loss508(1,i+3))"), 1)
        self.assertIn("Math.round(base*(1+(boost4(0)+boost4(4))/100))", staged_knowledge)
        self.assertEqual(staged_knowledge.count("<h3>Географія та пам’ять</h3>"), 2)
        self.assertIn("ліміт XP досягнуто", staged_knowledge)
        self.assertNotIn("Три основні шкали — рівень. Додаткові — резерв XP.", staged_knowledge)
        self.assertNotIn("Додаткові дисципліни поповнюють резерв XP.", staged_knowledge)
        with self.assertRaises(ValueError):
            stage_gameplay_pair(staged_main, knowledge)
        with self.assertRaises(ValueError):
            stage_gameplay_pair(main, staged_knowledge)

    def test_activated_gameplay_scripts(self):
        import re
        import subprocess
        from xp550_stage_boot import stage_gameplay_pair, stage_module_loading, XP_SCRIPT, MAIN_SCRIPT
        root = Path(__file__).resolve().parents[1]
        main, knowledge = stage_gameplay_pair(
            (root / "wild-life.html").read_text(encoding="utf-8"),
            (root / "knowledge550.js").read_text(encoding="utf-8"))
        main = stage_module_loading(main)
        self.assertEqual(main.count(XP_SCRIPT), 1)
        self.assertLess(main.index(XP_SCRIPT), main.index(MAIN_SCRIPT))
        scripts = re.findall(r"<script(?:\s[^>]*)?>(.*?)</script\s*>", main, flags=re.S|re.I)
        self.assertTrue(any("prepareXPBoot550(s,need())" in script for script in scripts))
        for script in scripts:
            if script.strip():
                subprocess.run(["node", "--check", "-"], input=script, text=True, check=True)
        subprocess.run(["node", "--check", "-"], input=knowledge, text=True, check=True)

    def test_knowledge_help(self):
        from xp550_stage_knowledge import stage_knowledge_help
        source = (Path(__file__).resolve().parents[1] / "knowledge550.js").read_text(encoding="utf-8")
        staged = stage_all_knowledge(source)
        candidate = stage_knowledge_help(staged)
        self.assertNotIn("Додаткові дисципліни поповнюють резерв XP.", candidate)
        self.assertEqual(candidate.count("Усі п’ять дисциплін обов’язкові. XP за відповіді зараховується до відповідної шкали."), 1)
        for invalid in ("", staged+staged, candidate):
            with self.assertRaises(ValueError):
                stage_knowledge_help(invalid)

    def test_knowledge_stats_ui(self):
        import subprocess
        from xp550_stage_knowledge import stage_knowledge_stats_ui
        root = Path(__file__).resolve().parents[1]
        source = (root / "knowledge550.js").read_text(encoding="utf-8")
        staged = stage_all_knowledge(source)
        candidate = stage_knowledge_stats_ui(staged)
        self.assertEqual(candidate.count("<h3>Географія та пам’ять</h3>"), 2)
        self.assertNotIn("<h3>Додаткові дисципліни</h3>", candidate)
        self.assertNotIn("Три основні шкали — рівень. Додаткові — резерв XP.", candidate)
        self.assertIn("ліміт XP досягнуто", candidate)
        self.assertIn("Ліміт XP<small>✓ Завершено</small>", candidate)
        self.assertIn("bar54(s.catXP[j+3],xpCap550(j))", candidate)
        subprocess.run(["node", "--check", "-"], input=candidate, text=True, check=True)
        for invalid in ("", staged+staged, candidate):
            with self.assertRaises(ValueError):
                stage_knowledge_stats_ui(invalid)

    def test_knowledge_hub_completion(self):
        import subprocess
        from xp550_stage_knowledge import stage_knowledge_hub_completion
        source = (Path(__file__).resolve().parents[1] / "knowledge550.js").read_text(encoding="utf-8")
        staged = stage_all_knowledge(source)
        candidate = stage_knowledge_hub_completion(staged)
        self.assertIn("data-hub-subject=\"${i}\" onclick=\"start550(${i})\" ${remaining(i)?'':'disabled'}", candidate)
        self.assertIn("${remaining(i)?'Грати ›':'✓ Завершено'}", candidate)
        subprocess.run(["node", "--check", "-"], input=candidate, text=True, check=True)
        for invalid in ("", staged+staged, candidate):
            with self.assertRaises(ValueError):
                stage_knowledge_hub_completion(invalid)

    def test_activation_candidate(self):
        import re
        import subprocess
        from xp550_stage_boot import stage_gameplay_pair, stage_module_loading, MAIN_SCRIPT, XP_SCRIPT
        root = Path(__file__).resolve().parents[1]
        main, knowledge = stage_gameplay_pair(
            (root / "wild-life.html").read_text(encoding="utf-8"),
            (root / "knowledge550.js").read_text(encoding="utf-8"))
        main = stage_module_loading(main)
        self.assertEqual(main.count(XP_SCRIPT), 1)
        self.assertLess(main.index(XP_SCRIPT), main.index(MAIN_SCRIPT))
        self.assertIn("Object.assign(s,prepareXPBoot550(s,need()))", main)
        self.assertIn("resolveXPAnswer550(s,need(),mode,", main)
        self.assertIn("resolveXPAnswer550(s,need(),i+3,", knowledge)
        for script in re.findall(r"<script>(.*?)</script>", main, re.S):
            subprocess.run(["node", "--check", "-"], input=script, text=True, check=True)
        subprocess.run(["node", "--check", "-"], input=knowledge, text=True, check=True)

    def test_missing_or_duplicate_markers(self):
        fixture = "\n".join((LEGACY_CALL, LEGACY_CAPS, BOOT_END))
        for marker in (LEGACY_CALL, LEGACY_CAPS, BOOT_END):
            with self.subTest(marker=marker):
                with self.assertRaises(ValueError):
                    stage_boot(fixture.replace(marker, ""))
                with self.assertRaises(ValueError):
                    stage_boot(fixture + "\n" + marker)

if __name__ == "__main__":
    unittest.main()
