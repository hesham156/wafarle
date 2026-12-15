/**
 * تعبئة بيانات التفعيل المطلوبة لكل منتج حسب نوعه (تشغيل مرة واحدة).
 *
 *   node server/scripts/seed-activation-fields.js
 *
 * المشكلة اللي بيحلها: 270 من 304 منتج شحن ألعاب/تطبيقات وأكواد، وتنفيذها محتاج
 * آيدي اللاعب أو المنطقة؛ والاشتراكات محتاجة البريد اللي هيتفعّل عليه. القايمة
 * دي مبنية على أقسام الكتالوج (src/lib/catalogSections.ts) مش على تخمين الاسم.
 *
 * آمن عند التكرار: بيعدّل بس المنتجات اللي لسه مالهاش حقول (activation_fields = '{}')،
 * فأي تعديل يدوي من لوحة الإدارة بعد كده ما بيتلمسش.
 */
import { pool } from '../db.js';

const GAME = ["onimusha-way-of-the-sword", "space-marine-2", "mangatoon", "snapchat-plus", "minecraft-dungeons", "payday-2", "aniimo", "oblivion-remastered", "arena-breakout-bonds", "ea-fc-24", "minecraft-java-bedrock", "black-myth-wukong", "battlefield-6", "sega-football-club-champions", "mecha-break", "yalla-live-gold", "age-of-empires-de", "doom-the-dark-ages", "genshin-impact-crystals", "xena-coins", "rednote", "honor-of-kings", "pubg-mobile-rp", "yaahlan", "jawaker-tokens", "castle-clash", "uncharted-legacy-of-thieves", "dayz", "psn-card-us", "dido", "goals", "battlefield-4", "valheim", "arc-raiders", "conquer-online", "resident-evil-7", "psn-card-sa", "skyrim", "spider-man-remastered", "watcher-of-realms", "stellaris", "sausage-man", "life-makeover", "playstation-plus", "dragonheir", "stellar-blade", "project-zomboid", "snowbreak", "epic-heroes-x-hero", "god-of-war-ragnarok", "clair-obscur-expedition-33", "land-of-empires", "xbox-card-sa", "tiktok-coins", "soulchill", "blue-protocol-star-resonance", "wesing", "zepeto", "psn-card-ae", "age-of-empires-4", "taka", "ea-fc-27", "delta-force-coins", "last-cloudia", "party-star", "v-rising", "gothic-1-remake", "helldivers-2", "destiny-rising", "starfield", "telegram-stars", "like-a-dragon-pirate-yakuza", "eudemons-online", "cyberpunk-2077", "project-sekai", "mixu", "haikyu-fly-high", "mango-live", "solo-leveling-arise-overdrive", "ensemble-stars-music", "firefly-live", "phantom-blade-zero", "the-blood-of-dawnwalker", "stumble-guys-gems", "mika-chat", "codm-cp", "oxide-survival-island", "crimson-desert", "poppo-live-coins", "devil-may-cry-peak-of-combat", "chamet-diamonds", "marvel-rivals-lattices", "terraria", "amar-coins", "silent-hill-f", "duet-night-abyss", "free-fire-diamonds", "yalla-ludo", "battlefield-3", "farlight-84", "blood-strike-gold", "death-stranding-directors-cut", "pso2-new-genesis", "the-division-resurgence", "sky", "knives-out", "ludo-club", "rotaeno", "crusader-kings-3", "afk-journey", "identity-v", "hiya", "borderlands-4", "likee-diamonds", "growtopia", "be-the-king", "path-to-nowhere", "zenless-zone-zero", "dunk-city-dynasty", "age-of-empires-3-de", "arena-breakout-infinite", "mafia-the-old-country", "walking-dead-survivors", "steam-wallet-usd", "battlefield-v", "mico-live-coins", "american-truck-simulator", "age-of-apes", "halame", "euro-truck-simulator", "valorant-points", "livu", "dying-light-the-beast", "roblox-card-sa", "age-of-empires-mobile", "matemet", "tango-coins", "infinite-lagrange", "hsr-oneiric-shard", "control-resonant", "idol-party", "once-human", "horizon-zero-dawn-remastered", "days-gone", "blood-strike-pass", "enshrouded", "bigo-live-diamonds", "pragmata", "digimon-story-time-stranger", "lost-soul-aside", "roblox-card-us", "tumile", "onmyoji-arena", "waho", "god-of-war", "nintendo-eshop-us", "spider-man-2", "ragnarok-x", "doomsday-last-survivors", "habi", "xbox-game-pass-us", "red-dead-redemption-2", "lifeafter", "sugo-coins", "lords-mobile-diamonds", "xbox-card-us", "ea-fc-mobile", "where-winds-meet", "metal-slug-awakening", "linky", "spark-live", "nba-2k27", "love-and-deepspace", "super-sus", "nioh-3", "apple-arcade", "monster-hunter-wilds", "the-last-of-us-part-1", "4fun-lite", "wuthering-waves-lunites", "marvel-tokon", "top-eleven", "atomic-heart", "returnal", "path-of-exile-2", "ea-fc-26", "ragnarok-origin", "resident-evil-requiem", "pc-game-pass", "modern-warships", "age-of-empires-2-de", "ludo-king", "titan-war", "yoho-coins", "heartopia", "pubg-mobile-uc", "mobile-legends-diamonds", "tom-and-jerry-chase", "euro-truck-simulator-2", "nba-2k26", "lita", "monster-hunter-outlanders", "death-stranding-2", "dc-dark-legion", "migo-live", "nikke", "eggy-party", "battlefield-2042", "nimo-tv", "guild-wars-2-expansions", "starmaker", "junko", "imo", "fortnite-card-sa", "mini-world-royale", "spider-man-miles-morales", "valorant-card-sa", "wartune-ultra", "tinder-voucher-eg", "magic-chess-go-go", "harry-potter-magic-awakened", "mount-and-blade-2-bannerlord", "top-war", "payday-the-heist", "league-of-legends-rp", "superlive", "destiny-2-collection", "piggy-go", "razer-gold-usd", "tokyo-ghoul-break-the-chains", "state-of-survival", "racing-master", "heroes-evolved", "battlefield-1"];
const EMAIL = ["chatgpt", "yango-play-sa", "adobe-creative", "edx-premium", "manus", "gemini", "crunchyroll", "apple-tv", "elevenlabs", "yango-play", "notion", "freenotes", "coursera-plus", "suno", "wattpad", "deezer", "viki", "f1-tv", "prime-video", "quillbot-premium", "capcut-pro", "xstream", "duolingo", "elsa-speak", "youtube-music", "udemy", "autodesk", "nba-league-pass", "spotify-premium", "starzplay-sports", "starzplay", "claude-pro", "busuu", "icloud-drive", "spacetoon-go", "apple-music", "perplexity-pro", "tod", "tarteel", "youtube-premium", "anghami-plus", "heygen", "skillshare", "thmanyah", "disney-plus", "hitv", "replit-core", "kling-ai", "microsoft-365", "osn-plus", "abjad", "linkedin", "zoom-pro", "shahid-vip", "google-one", "canva-pro", "soundcloud-artist-pro", "noor-play", "netflix", "iqraaly", "storytel", "muslim-pro", "ufc-fight-pass", "leonardo-ai", "audible", "watch-it", "stc-tv", "viu"];
const REGION = ["itunes-card-sa", "google-play-card-sa"];

const run = async (label, slugs, fields) => {
  if (!slugs.length) return;
  const { rowCount } = await pool.query(
    `UPDATE products SET activation_fields = $1::text[], updated_at = now()
      WHERE slug = ANY($2::text[]) AND activation_fields = '{}'`,
    [fields, slugs],
  );
  console.log(label + ': ' + rowCount + ' منتج ← ' + (fields.join(', ') || 'بدون'));
};

const main = async () => {
  await run('ألعاب وشحن', GAME, ['player_id', 'region']);
  await run('اشتراكات', EMAIL, ['account_email']);
  await run('بطاقات', REGION, ['region']);
  await pool.end();
};

main().catch((e) => { console.error(e.message); process.exit(1); });
