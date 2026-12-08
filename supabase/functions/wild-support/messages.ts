// Pure response module: no credentials, network access or database writes.
export type Lang = "uk" | "en";
export const commands = ["start","help","account","payments","bug","delete","support","language"] as const;
export type Command = typeof commands[number];
export const privacy = "https://wildhelp.github.io/wild-legend-studios/privacy.html";
export const deletion = "https://wildhelp.github.io/wild-legend-studios/delete-account.html";
export const messages: Record<Lang, Record<Command,string>> = {
 uk: {
 start: "Вітаємо у WILD SUPPORT! 🎮\nОфіційна підтримка WILD LEGEND STUDIOS. Оберіть категорію нижче.",
 help: "WILD LIFE: перевірте версію гри та підключення до інтернету. Не очищайте дані, якщо не зберегли прогрес. Для додаткової допомоги оберіть /support.",
 account: "Для Google-акаунта відкрийте Налаштування → Акаунт. Перед відновленням хмарної копії перевірте її рівень і дату. Якщо виникла помилка, оберіть /support. Не надсилайте паролі або токени.",
 payments: "Якщо покупка не нарахована, не повторюйте оплату. Зверніться до підтримки через /support. Публічні покупки ще не запущені. Не надсилайте реквізити картки, CVV або токени покупок.",
 bug: "Щоб повідомити про помилку, оберіть /support. Підготуйте версію гри, модель пристрою, опис проблеми та кроки відтворення. Приховайте особисті дані на скриншотах.",
 delete: "Видалення акаунта WILD LIFE є незворотним. Подайте запит через /support із темою «Видалення акаунта». Підтримка перевірить право власності через прив’язану електронну пошту та повідомить порядок виконання. Не надсилайте паролі, коди входу Google або платіжні реквізити. Видалення не здійснюється автоматично. Докладніше: "+deletion+"\nПолітика: "+privacy,
 support: "Для звернення до адміністратора використайте @wild1204. Автоматичне передавання звернень ще не активоване. Не надсилайте паролі, коди входу або фінансові реквізити.",
 language: "Оберіть мову / Choose your language"
 },
 en: {
 start: "Welcome to WILD SUPPORT! 🎮\nOfficial WILD LEGEND STUDIOS support. Choose a category below.",
 help: "WILD LIFE: check your game version and internet connection. Do not clear app data without backing up your progress. Choose /support for further assistance.",
 account: "Open Settings → Account for Google sign-in. Check the cloud backup level and date before restoring. Choose /support if an error occurs. Never send passwords or tokens.",
 payments: "If a purchase was not credited, do not pay again. Contact /support. Public purchases are not yet available. Never send card details, CVV or purchase tokens.",
 bug: "Choose /support to report a bug. Prepare the game version, device model, description and steps to reproduce. Hide personal information in screenshots.",
 delete: "Deleting your WILD LIFE account is irreversible. Submit a request through /support with the subject 'Account deletion'. Support will verify ownership using the linked email and explain the procedure. Never send passwords, Google login codes or payment credentials. Deletion is not automatic. Details: "+deletion+"\nPrivacy: "+privacy,
 support: "Contact the administrator at @wild1204. Automatic ticket forwarding is not active yet. Never send passwords, login codes or financial details.",
 language: "Choose your language / Оберіть мову"
 }
};
const labels: Record<Lang,string[]> = {
 uk:["🎮 Головне меню","❓ Допомога","👤 Акаунт","💰 Покупки","🐞 Повідомити про помилку","🗑️ Видалити акаунт","💬 Підтримка","🌐 Мова"],
 en:["🎮 Main menu","❓ Help","👤 Account","💰 Purchases","🐞 Report a bug","🗑️ Delete account","💬 Support","🌐 Language"]
};
export function response(lang: Lang, command: Command) {
 const keyboard = command === "language"
  ? [[{text:"🇺🇦 Українська",callback_data:"uk:start"},{text:"🇬🇧 English",callback_data:"en:start"}]]
  : commands.map((c,i)=>[{text:labels[lang][i],callback_data:lang+":"+c}]);
 return {text:messages[lang][command],reply_markup:{inline_keyboard:keyboard}};
}
export function parseCommand(text: string): Command | null {
 const match = /^\/([a-z]+)(?:@WildLegendSupportBot)?(?:\s|$)/i.exec(text.trim());
 const c = match?.[1].toLowerCase();
 return commands.includes(c as Command) ? c as Command : null;
}
