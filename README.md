# 🎮 Free Game Loot Tracker

מעקב חכם ובהיר אחר משחקי **פרימיום שמחולקים בחינם** (הנחה של 100%) בחנויות
כמו Steam, Epic Games ו-GOG — בלי משחקי Free-to-Play קבועים (כמו Fortnite).
ממשק בעברית, עיצוב AMOLED שחור-אמיתי, ו-PWA שניתן להתקין על המסך הראשי.

A lightweight, installable PWA (vanilla HTML/CSS/JS — no frameworks) that tracks
premium games currently given away for free.

---

## ✨ עיקרי היכולות

- **מקור נתונים חי** — [GamerPower API](https://www.gamerpower.com/api/giveaways?type=game)
  (`type=game` בלבד, כך שמשחקי F2P קבועים לא נכללים).
- **דה-דופליקציה חכמה (בלי ספאם)** — כל משחק מוצג **רק ביום הראשון** שבו נקלט.
  לאחר מכן הוא נשמר ב-`localStorage` ברשימת ה"נראו" ומוסתר.
  הזיכרון **מתאפס אוטומטית אחרי ~6 חודשים**, כך שאם אותו משחק יחזור להיות חינמי
  בשנה הבאה — תקבל/י התראה מחדש.
- **עדכון אוטומטי** — הנתונים נטענים מחדש ברגע פתיחת האפליקציה, וגם כשהיא חוזרת
  לפוקוס או כשהחיבור לאינטרנט חוזר.
- **ממשק בעברית (RTL)** עם מסך ראשי קליל וכרטיסיות, ומסך פרטים הכולל מחיר מקורי
  (מחוק → חינם), תאריכי תוקף, פלטפורמה, מספר אוספים וקישור ישיר לאיסוף.
- **ערכת AMOLED** עם רקע שחור-אמיתי (`#000000`) לחיסכון בסוללה, אנימציות CSS
  קלילות (תנועה/שקיפות בלבד), ואייקוני SVG חדים לכל פלטפורמה.
- **PWA** — `manifest.json` + Service Worker לטעינה מהירה, עבודה במצב אופליין
  (מציג נתונים שמורים) והתקנה על מסך הבית.

---

## 📁 מבנה הפרויקט

```
gameapp/
├── index.html          # מבנה ה-UI + ספריית אייקוני SVG מוטמעת
├── style.css           # ערכת AMOLED, גריד, אנימציות
├── app.js              # לוגיקה: API, דה-דופליקציה, מודאל, PWA
├── manifest.json       # הגדרות PWA
├── sw.js               # Service Worker (app-shell + אופליין)
├── favicon.svg         # אייקון וקטורי חד
├── icons/              # אייקוני PWA (192 / 512 / maskable / apple-touch)
└── tools/make_icons.py # סקריפט ליצירת האייקונים (Pillow)
```

## ▶️ הרצה מקומית

Service Worker דורש `http(s)` (לא `file://`). הריצו שרת סטטי פשוט:

```bash
cd gameapp
python3 -m http.server 8080
# פתחו http://localhost:8080
```

## 🚀 פריסה (Deploy)

כל אחסון סטטי מתאים — GitHub Pages / Netlify / Vercel / Cloudflare Pages.
פשוט מעלים את התיקייה כפי שהיא (אין שלב build).

> **הערה על CORS:** ברוב הדפדפנים הקריאה ל-GamerPower עובדת ישירות. ליתר ביטחון,
> `app.js` כולל גיבוי דרך פרוקסי CORS ציבורי (allorigins / corsproxy) אם הקריאה
> הישירה נחסמת — וגם נופל לנתונים שמורים מקומית במצב אופליין.

## 🎨 חידוש האייקונים

```bash
pip install pillow
python3 tools/make_icons.py
```
