# P2 human checks: Kannada review + real-speaker test

**For:** whoever does these two P2 checks (the native Kannada speaker, and the 5 test speakers on Sunday). Code can't settle either of them.

---

## 1. Native Kannada speaker review

**Your job:** read every line below out loud, as a worker or contractor would hear it.
- If it sounds natural and the meaning is right, write ✅ in the last column.
- If not, write the wording you'd use. P2 updates `backend/app/templates.py` and re-runs the tests.

Things to watch for:
- **Is it natural for a daily-wage worker?** Not bookish or formal.
- **Does it pronounce well with a Kannada voice?** If you can, play it with Chrome's or Sarvam's kn-IN voice.
- **Is the meaning exact?** The worker agrees to the readback, so it must match the English meaning.

### A. Questions (asked when Party A speaks Kannada)

| # | Field | Kannada (exact text the app speaks) | Meaning | OK? / fix |
|---|---|---|---|---|
| A1 | `rate` | ಕೂಲಿ ಎಷ್ಟು ರೂಪಾಯಿ? ಮೊತ್ತ ಮಾತ್ರ ಹೇಳಿ, ಉದಾಹರಣೆಗೆ 800 ರೂಪಾಯಿ. | How much is the wage? Just say the amount, like 800 rupees. | |
| A2 | `unit` | ಈ ಮೊತ್ತ ದಿನಕ್ಕೋ, ವಾರಕ್ಕೋ, ಅಥವಾ ತಿಂಗಳಿಗೋ? | Is that per day, per week, or per month? | |
| A3 | `pay_schedule` | ಸಂಬಳ ಯಾವಾಗ ಕೊಡುತ್ತೀರಿ? ಪ್ರತಿದಿನ, ಪ್ರತಿ ತಿಂಗಳು, ಅಥವಾ ವಾರದ ಒಂದು ದಿನ, ಉದಾಹರಣೆಗೆ ಪ್ರತಿ ಶನಿವಾರ? | When will the money be paid? Daily, monthly, or on a day each week, like every Saturday? | |
| A4 | `work_hours` | ದಿನಕ್ಕೆ ಎಷ್ಟು ಗಂಟೆ ಕೆಲಸ? ಉದಾಹರಣೆಗೆ 8 ಗಂಟೆ. | How many hours of work per day? For example, 8 hours. | |
| A5 | `food_included` | ಊಟ ಕೊಡುತ್ತೀರಾ? ಹೌದು ಅಥವಾ ಇಲ್ಲ ಹೇಳಿ. | Is food included? Say yes or no. | |
| A6 | `late_penalty_per_day` | ಸಂಬಳ ತಡವಾದರೆ ದಿನಕ್ಕೆ ಎಷ್ಟು ದಂಡ, ಅಂದರೆ ಎಷ್ಟು ರೂಪಾಯಿ ಹೆಚ್ಚು? ಮೊತ್ತ ಹೇಳಿ, ಅಥವಾ 'ಏನೂ ಇಲ್ಲ' ಎನ್ನಿ. | If payment is late, how many rupees extra per day? Say an amount, or say 'nothing'. | |
| A7 | `start_date` | ಕೆಲಸ ಯಾವಾಗಿನಿಂದ ಶುರು? ಇಂದು, ನಾಳೆ, ಅಥವಾ ಯಾವುದಾದರೂ ದಿನ, ಉದಾಹರಣೆಗೆ ಸೋಮವಾರ. | When does the work start? Today, tomorrow, or a day like Monday? | |

### B. Readbacks (what Party B hears before saying ಹೌದು / ಇಲ್ಲ)

**B1. Plan example**

- Kannada: Suresh ಮತ್ತು Raju ನಡುವಿನ ಒಪ್ಪಂದ: ಕೆಲಸ ನಾಳೆಯಿಂದ ಶುರು. ಕೂಲಿ ದಿನಕ್ಕೆ 800 ರೂಪಾಯಿ. ದಿನಕ್ಕೆ 8 ಗಂಟೆ ಕೆಲಸ. ಸಂಬಳ ಪ್ರತಿ ಶನಿವಾರ. ಊಟ ಕೊಡಲಾಗುತ್ತದೆ. ಸಂಬಳ ತಡವಾದರೆ ದಿನಕ್ಕೆ 50 ರೂಪಾಯಿ ಹೆಚ್ಚು.
- Meaning: Deal between Suresh and Raju: Work starts tomorrow. Wage 800 rupees per day. 8 hours of work a day. Paid every Saturday. Food is included. If payment is late, 50 rupees extra per day.
- OK? / fix:

**B2. Other variants**

- Kannada: Suresh ಮತ್ತು Raju ನಡುವಿನ ಒಪ್ಪಂದ: ಕೆಲಸ ಸೋಮವಾರದಿಂದ ಶುರು. ಕೂಲಿ ತಿಂಗಳಿಗೆ 15000 ರೂಪಾಯಿ. ದಿನಕ್ಕೆ 10 ಗಂಟೆ ಕೆಲಸ. ಸಂಬಳ ಪ್ರತಿ ತಿಂಗಳು. ಊಟ ಇಲ್ಲ. ಸಂಬಳ ತಡವಾದರೆ ಯಾವುದೇ ದಂಡ ಇಲ್ಲ.
- Meaning: Deal between Suresh and Raju: Work starts on Monday. Wage 15000 rupees per month. 10 hours of work a day. Paid every month. Food is not included. No penalty for late payment.
- OK? / fix:

**B3. Weekly / today / daily pay**

- Kannada: Suresh ಮತ್ತು Raju ನಡುವಿನ ಒಪ್ಪಂದ: ಕೆಲಸ ಇಂದಿನಿಂದ ಶುರು. ಕೂಲಿ ವಾರಕ್ಕೆ 5000 ರೂಪಾಯಿ. ದಿನಕ್ಕೆ 6 ಗಂಟೆ ಕೆಲಸ. ಸಂಬಳ ಪ್ರತಿದಿನ. ಊಟ ಕೊಡಲಾಗುತ್ತದೆ. ಸಂಬಳ ತಡವಾದರೆ ದಿನಕ್ಕೆ 100 ರೂಪಾಯಿ ಹೆಚ್ಚು.
- Meaning: Deal between Suresh and Raju: Work starts today. Wage 5000 rupees per week. 6 hours of work a day. Paid every day. Food is included. If payment is late, 100 rupees extra per day.
- OK? / fix:

### C. Words the app must understand in Kannada

Is anything missing that people commonly say? Add it here, and P2 adds it to `extract/rules.py` together with a test.

| Meaning | Words the app already understands |
|---|---|
| Yes | ಹೌದು, ಹೂ, ಹೂಂ, ಸರಿ…, ಓಕೆ, ಒಪ್ಪಿಗೆ…, ಒಪ್ಪುತ್ತೇನೆ… |
| No | ಇಲ್ಲ, ಇಲ್ಲಾ, ಇಲ್ಲಪ್ಪ, ಬೇಡ…, ತಪ್ಪು…, and any verb ending in -ಲ್ಲ (ಕೊಡಲ್ಲ, ಒಪ್ಪಲ್ಲ) |
| Numbers | ಒಂದು … ಹತ್ತು, ಇಪ್ಪತ್ತು … ತೊಂಬತ್ತು, ನೂರು, ಇನ್ನೂರು … ಒಂಬೈನೂರು, ಸಾವಿರ… |
| Rupees | ರೂಪಾಯಿ…, ರುಪಾಯಿ…, ರೂ |
| Per day / week / month | ದಿನ… (ದಿನಕ್ಕೆ), ದಿನಾ…, ವಾರ, ವಾರಕ್ಕೆ…, ತಿಂಗಳ… (ತಿಂಗಳಿಗೆ) |
| Hours | ಗಂಟೆ…, ತಾಸು… |
| Today / tomorrow | ಇಂದು, ಇಂದಿನ…, ಇವತ್ತು…, ನಾಳೆ… |
| Weekdays | ಸೋಮವಾರ… ಮಂಗಳವಾರ… ಬುಧವಾರ… ಗುರುವಾರ… ಶುಕ್ರವಾರ… ಶನಿವಾರ… ಭಾನುವಾರ… / ರವಿವಾರ… |
| Every | ಪ್ರತಿ, ಪ್ರತೀ |
| Pay / wage | ಸಂಬಳ…, ಪಗಾರ…, ಕೂಲಿ…, ಹಣ…, ದುಡ್ಡು… |
| Food | ಊಟ…, ತಿಂಡಿ… · "will give": ಕೊಡ್ತೀವಿ, ಕೊಡುತ್ತೇವೆ, ಸಿಗುತ್ತೆ, ಇದೆ |
| Late / penalty | ತಡ…, ದಂಡ…, ಹೆಚ್ಚು… · "nothing": ಏನೂ ಇಲ್ಲ, ಏನಿಲ್ಲ, ಯಾವುದೇ |

`…` means the word also matches with any ending attached (ದಿನಕ್ಕೆ, ಶನಿವಾರದಿಂದ, ನಾಳೆಯಿಂದ).

---

## 2. Real-speaker test (Sunday, after integration)

**Setup:**
- 5 people, mixing Hindi, Kannada and Hinglish speakers.
- At least one round in a noisy room.
- Chrome, keyless mode (no API keys).

**How to run it:**
1. Each speaker runs the full flow once: set up the two people, both consent, say the deal, answer the questions, then confirm.
2. After that, each speaker says the deal in their own words, not reading the plan's sentence.
3. Write down **every** miss in the log below:
   - "Heard" is the text the app printed in the transcript box, exactly as shown.
   - "Expected" is what it should have understood.

| # | Speaker / lang | Step | Heard (exact transcript) | Got | Expected | Fixed + test added? |
|---|---|---|---|---|---|---|
| 1 | | | | | | |
| 2 | | | | | | |
| 3 | | | | | | |
| 4 | | | | | | |
| 5 | | | | | | |

**What P2 does with each miss:**
- Missing word → add it to the word lists in `extract/rules.py`, and add the exact sentence to `tests/test_rules.py`.
- Wrong field → fix the rule, and add a regression test.
- Speech recognition misheard the words, so the transcript itself is wrong → not fixable in our rules. The readback-and-confirm loop catches it. Note it for the demo video.
