# Mobile Rhythm Game UI/UX Design

**Ava Everett and Craig Truitt**

---

## Why Mobile Rhythm Games?

### Origins

The first ever rhythm game was released in 1996, and mobile games picked up speed in 1998. [1][2]

### Prominence of the Genre

From *Guitar Hero* and *DDR* to *Just Dance* and *Piano Tiles*, there is an appeal for everyone.

### Accessibility

91% of American adults today own a smartphone, allowing them to play mobile rhythm games. [3]

---

## A New Style of Gameplay: Spreading Notes

In 2011, Philip Peng and Stephen Lane found that of eight mobile rhythm game types, the **Spreading Notes** style of gaming is the best in both “User Responsiveness” and “Gameplay Experience.” [4]

However, most rhythm games on the market utilize the **Falling Notes** style.

### The Eight Mobile Rhythm-Game Designs

The original comparison table groups the designs by what moves and what stays fixed.

| # | Design | Moving element | Fixed element | Description |
|---|---|---|---|---|
| 1 | Falling Notes | Notes | Hitboxes | Moving notes fall toward fixed hitboxes from top to bottom. |
| 2 | Spreading Notes | Notes | Hitboxes | Moving notes slide toward fixed hitboxes from centre to corners. |
| 3 | Focusing Notes | Notes | Hitboxes | Moving notes slide toward fixed hitboxes from corners to centre. |
| 4 | Grid | Expanding notes | Hitboxes | Expanding notes grow in fixed hitboxes at grid points. |
| 5 | Sliding Hitbox | Hitbox | Notes | Moving hitbox falls toward fixed notes appearing from top to bottom. |
| 6 | Expanding Hitbox | Hitbox | Notes | Expanding hitbox grows toward fixed notes from centre to corners. |
| 7 | Collapsing Hitbox | Hitbox | Notes | Collapsing hitbox shrinks toward fixed notes from corners to centre. |
| 8 | Appearing | Hitboxes | Notes | Collapsing hitboxes shrink around fixed notes appearing at grid points. |

The project uses Spreading Notes: the notes move outward along lanes toward fixed hit targets at the corners of the screen.

---

## A Breakdown of the Current Market

| Category | Audience and design focus |
|---|---|
| **Hyper-Casual Rhythm Games** | Rhythm games designed for casual, everyday players. |
| **Hardcore Rhythm Games** | Rhythm games designed with experienced players in mind. |
| **Gacha Rhythm Games** | Rhythm games with a character collection mechanic implemented. |

---

## Gathering Preliminary Data

We designed a form that could be sent to potential users to gather data such as:

- Familiarity with the genre.
- Preferred device(s).
- Reasons for playing a game.
- UI preferences.

### Survey Excerpt

**What draws you to a mobile game? (Select all that apply) \***

- [ ] Quick sessions to pass time / relax (hypercasual)
- [ ] Deep mechanics, high skill ceilings, and accuracy challenges (hardcore)
- [ ] Progression systems (levels, unlocks, characters)
- [ ] Story modes or side content
- [ ] Other: ______________________________

**For those who have played rhythm games before: What rhythm games do you gravitate towards?**

Long answer text.

**When playing a rhythm game, what gameplay features or elements matter most to you? \***

Long answer text.

---

## Design Inspirations: Gameplay

- *Tapsonic Top* — Neowiz
- *Maimai* — Sega
- *Superbeat Xonic* — Nurijoy

---

## Design Inspirations: Menus/Layout

- *Hypnosis Mic ARB* — Idea Factory
- *Hatsune Miku: Colorful Stage!* — Colorful Palette/Sega
- *Yu-Gi-Oh! Master Duel* — Konami
- *Hololive Dreams* — QualiArts / COVER

---

## Low-Fidelity Wireframes: Gameplay and Results; Song Select and Home Menu

The wireframes on this sheet produced detailed, screen-by-screen reproduction specs:

| Screen | JSON |
|---|---|
| Gameplay | [`wireframes/01_gameplay_screen.json`](wireframes/01_gameplay_screen.json) |
| Results | [`wireframes/02_results_screen.json`](wireframes/02_results_screen.json) |
| Rewards | [`wireframes/03_rewards_screen.json`](wireframes/03_rewards_screen.json) |
| Song Select | [`wireframes/04_song_select.json`](wireframes/04_song_select.json) |
| Home Menu | [`wireframes/05_home_menu.json`](wireframes/05_home_menu.json) |
| Start Screen | [`wireframes/06_start_screen.json`](wireframes/06_start_screen.json) |

Handwritten annotations and sketch notes are preserved in [`wireframe_notes_and_annotations.md`](wireframe_notes_and_annotations.md).

---

## Low-Fidelity Wireframes: Shop, Settings, and Customization

| Screen | JSON |
|---|---|
| Shop | [`wireframes/07_shop.json`](wireframes/07_shop.json) |
| Skin Detail Pop-up | [`wireframes/08_skin_detail_popup.json`](wireframes/08_skin_detail_popup.json) |
| Settings | [`wireframes/09_settings.json`](wireframes/09_settings.json) |
| Customization Menu | [`wireframes/10_customization_menu.json`](wireframes/10_customization_menu.json) |

The design uses a landscape mobile layout with rounded panels, a persistent coin balance in the shop, and feedback through selection, hatching, and pop-ups. The customization screen intentionally mirrors the shop layout while serving a different purpose: equipping owned cosmetics rather than buying new ones.

---

## High-Fidelity Wireframes

- Will simulate real gameplay.
- Will contain basic menu navigation.

### Approach

1. Develop core assets and UI pieces.
2. Piece together one playable demo (about 30 seconds).
3. Develop the menu.

*Not an actual wireframe.*

---

## User Testing

- Test high-fidelity wireframes.
- Group users by rhythm game familiarity.
- Take feedback and iterate wireframes.

### Approach

- Provide users access to the demo.
- If possible, use telemetry for analysis.
- Additionally provide a survey to users.

---

## Future Ideas

- Develop game engine.
- Develop levels.
- Connect UI with system.
- Develop additional UI for gamification.
- Continue getting feedback as the app develops.

---

## Thanks!

Do you have any questions?

---

## Sources

1. IGN, “The History of Music Games.” <https://web.archive.org/web/20180531220623/https://www.ign.com/articles/2014/10/21/the-history-of-music-games>
2. PocketGamer.biz, “A brief history of mobile games: In the beginning, there was Snake.” <https://www.pocketgamer.biz/a-brief-history-of-mobile-games-in-the-beginning-there-was-snake/>
3. Pew Research Center, “Mobile Fact Sheet.” <https://www.pewresearch.org/internet/fact-sheet/mobile/>
4. Philip Peng and Stephen Lane, “Spreading Notes” abstract. <https://beatsportable.com/static/misc/cis400/siggraph/abstract.pdf>

**Credits:** This presentation template was created by Slidesgo, and includes icons by Flaticon, and infographics & images by Freepik.
