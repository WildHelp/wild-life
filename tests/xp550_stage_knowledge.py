"""Single staged knowledge entry point; no runtime activation.
Reuse the tested progress and answer transformations, never apply both paths.
"""
from xp550_stage_boot import once, stage_knowledge_progress, stage_knowledge_answer

def stage_knowledge(source):
    source = stage_knowledge_answer(stage_knowledge_progress(source))
    for cls in ("extraLabel550", "extraDivider551"):
        source = once(source, f'class="{cls}">ДОДАТКОВИЙ РОЗВИТОК', f'class="{cls}">ОБОВ’ЯЗКОВІ ДИСЦИПЛІНИ')
    source = once(source, "Три основні шкали — рівень. Додатковий XP застосовується автоматично.", "Заповни всі п’ять шкал, щоб підвищити рівень.")
    return source


from xp550_stage_boot import stage_knowledge_limits, stage_knowledge_penalty, stage_knowledge_coin_stats, stage_knowledge_asset_bonus

def stage_all_knowledge(source):
    """Compose all five-track knowledge changes exactly once; candidate only."""
    return stage_knowledge_asset_bonus(stage_knowledge_coin_stats(stage_knowledge_penalty(stage_knowledge_limits(stage_knowledge(source)))))


# Update the XP help modal to match direct mandatory discipline progress.
def stage_knowledge_help(source):
    return once(source, "Додаткові дисципліни поповнюють резерв XP.", "Усі п’ять дисциплін обов’язкові. XP за відповіді зараховується до відповідної шкали.")


# Keep statistics wording and completion controls consistent with mandatory tracks.
def stage_knowledge_stats_ui(source):
    for prefix in ("const oldStats550=views54.stats;views54.stats=function()", "views54.stats=function()"):
        marker = "\n" + prefix + "{let html=oldStats550();if(statsDetail543)return html+panel54(`<h3>Додаткові дисципліни</h3>"
        source = once(source, marker, marker.replace("Додаткові дисципліни", "Географія та пам’ять"))
    source = once(source, "Три основні шкали — рівень. Додаткові — резерв XP.", "Заповни всі п’ять шкал, щоб підвищити рівень.")
    source = once(source, 'onclick="start550(${i})" aria-label="${additionalNames550[j]}: розпочати завдання"', 'onclick="start550(${i})" ${remaining(i)?\'\':\'disabled\'} aria-label="${additionalNames550[j]}: ${remaining(i)?\'розпочати завдання\':\'ліміт XP досягнуто\'}"')
    return once(source, '<span class="quizAction543">Грати ›<small>До +5 XP</small></span>', '<span class="quizAction543">${remaining(i)?\'Грати ›<small>До +5 XP</small>\':\'Ліміт XP<small>✓ Завершено</small>\'}</span>')


# Keep the hub cards consistent with the completed-track guard, without altering their art.
def stage_knowledge_hub_completion(source):
    source = once(source, 'data-hub-subject="${i}" onclick="start550(${i})">', 'data-hub-subject="${i}" onclick="start550(${i})" ${remaining(i)?\'\':\'disabled\'}>')
    return once(source, '<span class="quizPlay544">Грати ›</span></div></button>', '<span class="quizPlay544">${remaining(i)?\'Грати ›\':\'✓ Завершено\'}</span></div></button>')
