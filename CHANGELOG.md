# Changelog

One entry per build that testers can install. To see which build you have, open Android Settings, Apps, Grimoire.

## 0.2.19 alpha

Released 30 December 2026. [Download it from GitHub Releases](https://github.com/nkvanch/Grimoire/releases/tag/v0.2.19-alpha).

APK SHA-256: 9e8e237b294442d12800ac363be831799f5f36f175b5755065af8ea3e875ad7c

Same signing key as 0.2.18, so it installs over 0.2.0 to 0.2.18 as a normal update and keeps your characters.

### New

- Import monsters. In Homebrew, "Import Monsters" opens a PDF book, a text or Markdown file, a Grimoire pack, or the JSON of Open5e, the 5e SRD API, 5etools, Improved Initiative and Foundry. You can also paste stat blocks. It lists what it found and what looks wrong, and the monsters you tick become your own: change them, put them in a fight, export them.
- The 330 monsters of the 2024 rules (SRD 5.2.1). Monster lists start on your campaign's rules, and one tap shows both editions.
- A homebrew entry that names the page it comes from shows the link, and a tap opens it in your browser.
- Poisons, traps, contagions and hirelings of the 2024 rules have entries of their own in the Rules Reference.
- Every finished step of character creation shows what you picked in it, and each pick can be changed later without starting again.
- Races, subraces and backgrounds say which abilities they raise, and you can filter by that and by what else they give. The filters count for homebrew too.
- You can import a homebrew pack in the middle of creating a character.
- Every list you pick a skill from says the ability it is based on, like "Stealth (DEX)".
- Homebrew can make infusions, and one more option for a list a class picks from, such as an invocation.
- A character of a class that infuses items has one list for it on the sheet: read, put on, take off, swap, learn another.

### Fixed

- The 322 monsters of the 2014 rules are now taken from the SRD 5.1 itself. Before, some had wrong hit points or armor class, and many had missing or merged traits and attacks.
- Changing an item, a species, a subrace or a background that came from a pack no longer loses parts of it. If you changed one before this version, import its pack again and choose Replace for that entry.
- Taking a trait off a monster, or adding one, no longer loses its other limited uses, such as legendary actions.
- Tables in 2024 spells, magic items and rules can be read, and lost dashes are back (a "level 35 spell slot" is 3-5 again).
- Items are no longer filed by parts of their names: a Signet Ring was a weapon, and a Holy Avenger was not.
- Packs with thousands of entries open, import and are removed much faster.
- Removing a pack keeps the entries another installed pack has too, and updating a pack leaves another author's entries alone.
- The close button of "Add a Class" and "Add feat" was under the clock on some phones.
- Trained skills showed only the ability bonus on the Abilities tab, on paper and to the DM. They show the real total now.
- Backgrounds and races give the tools and languages their text names. A character made before is asked once: "Add them" or "No, thanks".
- Weapons, conditions and monsters past the first few could not be reached in some lists.
- In creation a chosen subrace could get lost, one of two skill choices too, a starting level changed later did nothing, and a feat taken off left things behind.
- Changing the background or the class in creation no longer leaves the old gear and picks on the character.
- Healing in beast form goes to the form, and a 2024 druid keeps its own hit points in it.
- In a live room, damage accepted from the DM takes temporary hit points and a beast form first and counts for death saves, and the DM hears of a failed save, a condition or concentration at once.
- Fights, house rules and your own records ask before typed work is thrown away.
- A homebrew class that says how it casts gets its spell slots, and "Prepare" stops at the highest spell level you can prepare.
- A homebrew class gets all of its sheet: the number of items it can infuse and attune, and the button to prepare spells.
- A few options of other books had slipped into the SRD pack: six traits of the half-elf, who has Skill Versatility now as in the SRD, and one favored terrain of the ranger. Characters keep what they have.
- On small phones and with large text, long rows wrap, and the dice button no longer covers the end of a tab.
- The rules of every class, race and subclass were compared with the numbers of both rule books, level by level, and what differed was corrected. Characters you already have get the corrections when you open them. What you took off yourself stays off.
- Bard, Ranger and Rogue taken as a second class ask for their skill, and the Bard for an instrument. A 2014 Ranger also gives medium armor and shields.
- Bardic Inspiration, Divine Sense and Cleansing Touch of the 2014 rules follow your Charisma.
- Domains, oaths, circles and patrons give all of their spells, at the right level. A 2024 elf, gnome or tiefling gets the spells of its own lineage only.
- With two classes, what waits for a class level no longer counts the levels of the other class, and neither do the dice of Sneak Attack or Divine Strike.
- Damage that grows with your level grows: a dragonborn's breath, the Divine Strike of the Life domain.
- The 2014 Aura of Protection adds to your saving throws, and a saving throw proficiency from two places counts once.
- Magical Secrets offers the spells of every class.
- The reminder to keep concentration comes wherever damage is taken, with the damage that really landed.
- A homebrew class whose levels name no hit die uses the one of the class, and an import says which level of a file is wrong.
- A character made in the desktop app can level up, take a long rest and raise its abilities on the phone. The phone refused all three before.
- A magic item can add to the darkvision you have: with Goggles of Night someone who sees 60 feet in the dark sees 120.
- The preview before you put an item on names every change, also a sense, an ability score, a saving throw or hit points. It said "No mechanical change" for some items that change one.
- An infusion lists the items it fits first, and the others under "Other items".
- "Back" leaves the steps of character creation with one press. It walked through every finished step before.
- The Warlock stands under "Pact Magic" in the class filters, not under "Half Caster".
- Rules texts no longer hold notes about the app. What you have to do yourself says "Apply this by hand."

## 0.2.18 alpha

Released 26 December 2026. [Download it from GitHub Releases](https://github.com/nkvanch/Grimoire/releases/tag/v0.2.18-alpha).

APK SHA-256: f0deefd2b7a2432285283c50e4157085d66d5efd36e47a36df3957a6c76b8890

Same signing key as 0.2.17, so it installs over 0.2.0 to 0.2.17 as a normal update and keeps your characters.

### New

- Folders for the pages of a campaign. "New folder" makes one, for example for a session or a place, and you choose a page's folder where you write the page. You can rename or delete a folder, and deleting it keeps its pages.
- Export asks what to call the new folder, then where to put it. Each folder of pages becomes a folder inside it.
- A backup carries the folders, and Grimoire Desktop 0.1.6 has them too.

## 0.2.17 alpha

Released 25 December 2026. [Download it from GitHub Releases](https://github.com/nkvanch/Grimoire/releases/tag/v0.2.17-alpha).

APK SHA-256: 94d74a476e149045e0ce2402b45a562be4ed93e664c6a9613cb1a62a90abd7de

Same signing key as 0.2.16, so it installs over 0.2.0 to 0.2.16 as a normal update and keeps your characters.

### New

- A campaign has pages now, for its people, places, things and notes. Write a page's name in a quest, the session log or another page, and the name is a link by itself. A page lists where it is mentioned.
- Show to the players puts a page's picture and what the players may know on the whole screen, to hold up to the table. Your own text on the page is not part of it.
- Search looks through the campaign: its pages, quests, session log, notes and prepared fights.
- Bring in your own notes: a Markdown file is split into pages at its headings, or several files come in at once. Export writes a folder that Obsidian opens.
- A backup carries the pages and their pictures, and Grimoire Desktop reads them.

### Fixed

- Restoring a backup whose campaign you changed since puts the backup's version beside yours, now with "(copy)" after its name. Both had the same name before. Restoring the same backup again does not add another.
- The on-screen keyboard no longer covers the last fields of a page and the button under them, for example in the homebrew builders. The page ends above it now.
- The date in a backup's file name is the day where you are. Late in the evening or just after midnight it could be off by one.

## 0.2.16 alpha

Released 24 December 2026. [Download it from GitHub Releases](https://github.com/nkvanch/Grimoire/releases/tag/v0.2.16-alpha).

APK SHA-256: 03bbb7c9f077ef1cf9629d9107631c50e7c8e551b10e1c020b8d6fef35984833

Same signing key as 0.2.15, so it installs over 0.2.0 to 0.2.15 as a normal update and keeps your characters.

### New

- A backup now holds your campaigns with their prepared fights, and your house rules, not only characters and homebrew. Restoring the same backup twice adds nothing twice. Grimoire Desktop reads it too.
- Home opens the full dice roller, with advantage, disadvantage and the last rolls.

### Fixed

- Buttons at the bottom of a pop-up, like Done, Cancel or Start hosting, could lie below the edge of a small screen, or with large text, where nobody could reach them. Pop-ups scroll now when they do not fit.
- The filters of the monster, item and spell lists no longer push the list off a small screen, and titles, names and conditions that were cut in half are whole, also with large text.
- The fight tracker no longer undoes healing or damage that was entered on the character sheet.
- A homebrew spell that needs concentration starts it from Actions and Favorites and when the DM casts it, not only from the Spells tab.
- A homebrew spell you concentrate on shows its name, not its id.
- Removing a homebrew package no longer deletes homebrew of your own that was in the same file, and an updated package still knows all of its records.
- You are warned before a restore replaces a spell list you changed.
- When saved campaigns or fights cannot be read, the app says so instead of showing an empty list.

## 0.2.15 alpha

Released 24 December 2026. [Download it from GitHub Releases](https://github.com/nkvanch/Grimoire/releases/tag/v0.2.15-alpha).

APK SHA-256: 492a4bd089c2b675be6114cec2e320cabb8d08fadf2494bdc604ccff90359fcc

Same signing key as 0.2.14, so it installs over 0.2.0 to 0.2.14 as a normal update and keeps your characters.

### New

- A new look: near-black or bone with one gold, and headings in EB Garamond. Every page is where it was.
- A light theme. Settings, Colours: same as the phone, light or dark.
- A campaign remembers the characters that joined the live sessions you host as its DM, with their last hit points and armour class, and lists them when no session runs.
- Settings has a Help section that opens the guides on the website.
- A new app icon.

### Fixed

- Start hosting from a campaign opens the room with its code. The room used to start while you stayed on the Campaigns page, and pressing the button again ended it.
- The screen stays on after you leave the app with Back and open it again. It could go dark, sometimes with an error that names ExpoKeepAwake.
- Two changes to a campaign at the same moment no longer undo each other, like notes you type while the app saves something else.
- Add Condition shows the names of the conditions ("Blinded", not "blinded").
- A browser that cannot keep your characters, like the one inside Instagram or Facebook, is told so at the start of the browser version instead of failing later.

## 0.2.14 alpha

Released 13 December 2026. [Download it from GitHub Releases](https://github.com/nkvanch/Grimoire/releases/tag/v0.2.14-alpha).

APK SHA-256: 69826b7ab4d808d20d5ae495f30a66d2f02b20a5e9f6e00c35512571be45241d

Same signing key as 0.2.13, so it installs over 0.2.0 to 0.2.13 as a normal update and keeps your characters.

### New

- New colours: the app now uses the same dark ink and cinnabar red as the website and the desktop app. The small grey text is easier to read.

### Fixed

- Dwarven Toughness (Hill Dwarf) and Draconic Resilience (2014) now add their hit points. Characters made before get them too, without any change to their saved data.
- A hit point bonus that grows with a class's level counts the levels in that class, not your total level. A Fighter 5 / Sorcerer 1 gets 1 HP from Draconic Resilience, not 6.
- The Rest preview names the conditions a rest ends ("Blinded", not "blinded").
- In character creation, the 2024 classes open to their description. They opened to an empty panel.

## 0.2.13 alpha

Released 12 December 2026. [Download it from GitHub Releases](https://github.com/nkvanch/Grimoire/releases/tag/v0.2.13-alpha).

APK SHA-256: 169e322e497f433d9dc14e978c69adc80d0313736212564562fd294126e52e5b

Same signing key as 0.2.12, so it installs over 0.2.0 to 0.2.12 as a normal update and keeps your characters.

### New

- The QR scanner now reads the room code on your phone by itself. The app no longer contains Google's ML Kit, the library it used before, which sent usage numbers to Google.
- The app no longer asks for the "change network state" permission. It never used it.
- The source code in this repository now holds only SRD content: the names of content outside the SRD are gone from the code, the comments and the tests.

### Fixed

- One character that could not be read no longer hides all your characters when the app starts.
- Going Back from Character Basics and then Continue keeps what you entered.
- A natural 20 on a death save brings the character back at 1 HP.
- A multiclass character with only one spellcasting class now gets that class's own spell slots. A Paladin 5 / Fighter 1 had 3 first-level slots and no second-level ones; it now has 4 and 2. A saved character is put right at its next level-up.
- Unarmored Defense counts only when you wear no armor, and for a Monk only without a shield too.
- Jack of All Trades and Remarkable Athlete add half your proficiency bonus.
- Draconic Resilience gives AC 13 plus your Dexterity modifier, and only when you wear no armor. In armor it replaced the armor's AC.
- The ability score cap counts your own score, not one an item sets, and an item that sets a score never lowers a higher one.
- Incapacitated ends Concentration under the 2014 rules too. The concentration save DC stops at 30 under the 2024 rules.
- A 2024 character gets every Hit Die back on a long rest unless the table says otherwise, and Campaign Settings now shows that as the book rule.
- Skill checks on the sheet use your beast form's scores while you are in one.
- The Scores and Review screens show the same scores as the saved sheet. A negative bonus reads "-2 bonus", not "+-2 race".
- Confirming a preview (a rest, a level-up and the others) no longer undoes a change made while it was open, like damage the DM sent.
- A character that failed to save is tried again, and the warning stays until it is saved.
- A backup or package that is not in the right shape is refused before anything is written. A restore stops at the first character it could not write instead of counting it as restored. Removing or updating a pack no longer deletes records another pack still uses.
- Imported content can no longer pose as official. A record with the id of an official one shows as a conflict and is left out unless you choose otherwise, and the gold OFFICIAL badge needs a valid signature.
- In a live session, a monster's HP state that the DM hid no longer reaches the players' log.
- A player who alone lost the network no longer moves to a co-host that took nothing over. They keep trying the host.
- When the host comes back on another network, players can rejoin the same room. The room has to prove it is the same one before a player's saved key is used.
- A live room limits what other devices can make it keep: very long names and messages are refused, and it remembers at most 32 devices.
- The Compendium no longer filters and sorts everything again on each tap, and a search that finds nothing keeps the keyboard open.

## 0.2.12 alpha

Released 6 December 2026. [Download it from GitHub Releases](https://github.com/nkvanch/Grimoire/releases/tag/v0.2.12-alpha).

APK SHA-256: 87e41f9c06bc503a61c688400def05820636d1835d56d814db87a7aa3e399910

Same signing key as 0.2.11, so it installs over 0.2.0 to 0.2.11 as a normal update and keeps your characters.

### New

- In a live session a player now plays from their own character sheet. Joining opens your sheet with a live bar at the top: the room code, whether you are connected, how many DM requests are waiting, and a link to the table.
- A DM request now pops up over your sheet. You can accept it, change it, turn it down, or leave it for later, and the bar counts the ones you left.

### Fixed

- When a co-host takes the room over and nobody goes on there with it, it now goes back to the old host as soon as that host can be reached again. Before, the table could end up split into two rooms.
- A host whose room was taken over now waits a moment before offering to join the new room when nobody is playing there, since the other device usually comes back by itself. After joining a room taken over, it is no longer offered to resume its old room.
- When the host ends a session, a guest is told so, and is no longer offered a reconnect that cannot work or told that its changes will sync later.
- A join that fails now says why in plain words: no answer, no room open at that address, or no network. It showed the raw system error.
- The PC version gives up after 5 seconds when a host does not answer, like the phone, instead of waiting for the system to time out.
- Changing a damage request now labels the amount "HP change (minus is damage)". It said "Heal".
- When a room's key has changed, the warning no longer shows the old room underneath it, and "Reconnect as before" is offered only for the same room.
- A device that joined a room shows its host as connected while it is connected to it.

## 0.2.11 alpha

Released 3 December 2026. [Download it from GitHub Releases](https://github.com/nkvanch/Grimoire/releases/tag/v0.2.11-alpha).

APK SHA-256: e21ba03d8ff4ac6f70dfdbf2640044779c9a24fd8745a56f1f085f12148c82ce

Same signing key as 0.2.10, so it installs over 0.2.0 to 0.2.10 as a normal update and keeps your characters.

### Fixed

- When a host stops hosting, a co-host now takes the room over in about 20 seconds. It could take about two minutes, because the device kept waiting on a host that did not answer.
- A device that cannot reconnect to a room now shows a message, where it showed nothing, and the message goes away once it is connected again. When the room does not answer, it says "No answer from" the address and what to check.

## 0.2.10 alpha

Released 3 December 2026. [Download it from GitHub Releases](https://github.com/nkvanch/Grimoire/releases/tag/v0.2.10-alpha).

APK SHA-256: 7b675e20d985ab47dd0237f1c9b59dfb0b83154f86eb62c8e03bc5a81affe1ca

Same signing key as 0.2.9, so it installs over 0.2.0 to 0.2.9 as a normal update and keeps your characters.

### Fixed

- A phone that had hosted a live session before can host one again. Its new room refused the phone itself and showed the old room.
- When a room ends or its host stops hosting, the other devices are let go, instead of showing Connected to a room that is gone. A device whose room ended stops there; after the host stops, the others keep trying, and a co-host can take the room over.

## 0.2.9 alpha

Released 2 December 2026. [Download it from GitHub Releases](https://github.com/nkvanch/Grimoire/releases/tag/v0.2.9-alpha).

APK SHA-256: 9f386d035cbe4023521d821440b3743ab2a92e58efe3534e87ed0056b7ddfb5b

Same signing key as 0.2.8, so it installs over 0.2.0 to 0.2.8 as a normal update and keeps your characters.

### New

- Tap HP, AC or Speed at the top of the sheet to see how it is worked out: hit dice, Constitution, bonuses and the rest.
- A magic weapon that leaves its base open, such as "Weapon, +1, +2, or +3" or Flame Tongue, asks which weapon it is, and its card shows that weapon's mastery. Magic ammunition asks which kind it is.
- When your table allows it, you can go past a rule on purpose: raise the ability cap for a character, spend a hit die with none left, or Wild Shape into a form past the Druid's limits. The sheet records it as overruled.
- A character keeps the versions of the content it was made with, so editing a homebrew item or updating a pack no longer changes it until you choose. Versions shows what would change on the sheet before you move it onto the installed ones.
- Your own categories and games, under Homebrew: keep, view and edit records of your own categories, design a category, and build a game with what its DM keeps from the players.
- Packages can add skills, tools, languages and weapon types, and they appear wherever the books' ones do, Weapon Mastery included. The item builder has a Weapon Mastery row.
- A restore asks, for each character already on the phone, whether to replace it or add a copy, and can delete what it added. It also brings in the campaigns and house rules of a desktop backup.
- A DM can hand the session prep to another device, sealed so only that device can open it, or save it as a file.
- Live sessions: if the host drops, a co-host takes the room over and everyone follows it there. The host can let in only devices whose connection is protected.
- A campaign's rules version and package rules are notices, not locks: what a campaign does not allow is marked in the pickers, and the DM is told. A DM can ban subclasses for a campaign.

### Fixed

- SRD corrections: a 2024 Paladin or Ranger counts half its levels rounded up for multiclass spell slots; a flat damage reduction comes before resistance, in a beast form too; an ability score improvement is +2 in all and is refused when it would raise nothing; a hit die heals with your own Constitution.
- A proficiency with a weapon counts for a magic weapon named after it.
- The flanking house rule is shown under your attacks.
- Home offers the character you just made or imported.
- The maximum hit points breakdown says "1 level", not "1 levels".

## 0.2.8 alpha

Released 19 November 2026. [Download it from GitHub Releases](https://github.com/nkvanch/Grimoire/releases/tag/v0.2.8-alpha).

APK SHA-256: da59e1be5c634246ed77edce1470dd8747d99770c350cc0b4a221839d90cc250

Same signing key as 0.2.6, so it installs over 0.2.0 to 0.2.6 as a normal update and keeps your characters.

### New

- Magic armor that leaves its base open, such as Adamantine Armor or Armor of Resistance, asks on the item which base armor it is. "Armor, +1, +2, or +3", "Shield, +1, +2, or +3" and "Weapon, +1, +2, or +3" ask which bonus.
- Great Weapon Fighting and Two-Weapon Fighting count. A 1 or 2 on a damage die is rolled again (2014 rules) or counts as 3 (2024 rules), and two light weapons give an off-hand attack as a Bonus Action.
- 2014 backgrounds give their starting equipment and gold.
- Creation asks for class options such as a Fighting Style in their own step, and skips the Spells step for a class without spells.
- Campaigns are kept on the DM's phone only. To play over Wi-Fi you start a live session, and the old campaign sync is gone.

### Fixed

- Only one suit of armor and one shield are worn at a time. Putting on another takes the first off, and the preview says so.
- Magic armor gets its bonus even when its text does not state it (Efreeti Chain 19, Dragon Scale Mail 15), and an unattuned magic armor or weapon still works as plain armor or a plain weapon.
- Magic items the SRD 5.1 text marks "requires attunement" now need it. After updating, an item you wear may need to be attuned on the sheet.
- Each condition is listed once in the condition picker.
- With the keyboard open, a tap on a list item works the first time, and pop-ups stay above the keyboard.
- The dice button no longer covers the Long Rest button.
- Spell cards show healing dice again, and a failed save no longer leaves the Save button stuck.
- Fighting styles are no longer marked flavor-only, and their texts no longer say to add the bonus yourself.

## 0.2.6 alpha

Released 15 November 2026. [Download it from GitHub Releases](https://github.com/nkvanch/Grimoire/releases/tag/v0.2.6-alpha).

APK SHA-256: 979451627d9642d6958fea9bc6a72852318d63075abb8961da5402e53a394653

Same signing key as 0.2.5, so it installs over 0.2.0 to 0.2.5 as a normal update and keeps your characters.

### Fixed

- Equipped armor sets your Armor Class from the armor itself, for example Plate Armor gives 18, also for armor whose data had no AC rule of its own. A shield adds 2, and a magic bonus stated in the name or text is added.
- Screen readers name each Use button after its card, and the label no longer stays on "Overrule" after the card is available again.

## 0.2.5 alpha

Released 15 November 2026. [Download it from GitHub Releases](https://github.com/nkvanch/Grimoire/releases/tag/v0.2.5-alpha).

APK SHA-256: 149f1a76e718f9b16dbb6fa9bb14aeda6de3f6b867db5c106e2d1e69441662ef

Same signing key as 0.2.4, so it installs over 0.2.0 to 0.2.4 as a normal update and keeps your characters.

### New

- Tap an action card or a resource to see its full description. Tapping never uses it.
- Cleric, Druid and Paladin prepare spells from their class list on the Spells tab, which shows how many are prepared and asks before going past the limit (a warning, not a rule).
- Remove a spell from a character after creation.
- An updated app brings fixes to its SRD packs to devices that installed them with an earlier version. Your characters, homebrew and imported packs are left as they are.

### Fixed

- A weapon attack used from its card is one attack of the Attack action, so Extra Attack works from any attack card instead of asking to overrule the second attack.
- Action Surge gives an additional action.
- Renaming an item renames its own feature too, so its mode switch and other labels follow, including items renamed before.

## 0.2.4 alpha

Released 15 November 2026. [Download it from GitHub Releases](https://github.com/nkvanch/Grimoire/releases/tag/v0.2.4-alpha).

APK SHA-256: f657c44bd4a7c08b9064488d6184fa3579e302c38f0266256746ac972ec41252

Same signing key as 0.2.3, so it installs over 0.2.0 to 0.2.3 as a normal update and keeps your characters.

### New

- A PDF character sheet, two pages, in three looks: Illuminated, Astrolabe and Ledger.
- A character info page on the sheet, a portrait for each character, and renaming a character after creation.
- Setting an ability score by its total, and customising an item you own (its name, description, uses and what it does to ability scores). An official item becomes your own homebrew copy.
- Modes: a feature or an item can switch between ways it works, chosen on the sheet.
- Pictures for homebrew content, an icon and a large picture, shown in the Compendium and your library. Big photos are shrunk to fit.
- Builders can ask the player for skills, an ability improvement or feat, spells, or a pick from a feature pool, and a class can say what it grants when taken as a second class.
- Multiclassing checks the ability scores each class needs, with Overrule for tables that allow it. Overrule also lets you use a card with no slot left, a spent resource or an action already used, and go past the attunement limit.
- House rules apply: feats can be switched off, and failed death saves can carry over until a long rest.
- The Compendium shows each entry's details: a class or subclass lists its features by level, an item its cost, weight, properties and features. Each row says which edition it is from.
- Leaving a builder or closing an editing pop-up with unsaved changes asks before discarding them.
- About & Legal shows the app version.
- Live sessions between devices are encrypted, and each device remembers the room it joined so another device cannot pretend to be it later. The app still says to use live play only on networks you trust.

### Fixed

- Maximum hit points now follow Constitution whatever changes it, an item, a mode, a feature or a condition, not only improvements and feats. Characters saved before are put right when they load.
- An item that sets an ability score, like a Belt of Giant Strength, gives exactly that score.
- The Defense fighting style reads the armor you wear instead of asking, and Archery and Dueling now count on your weapon attacks.
- Critical Hit is offered only on attack rolls, not on healing or saving throw spells.
- Buttons and text boxes are named for screen readers.
- Pop-ups no longer put their buttons under the Android navigation bar.
- Name boxes no longer autocorrect invented names.
- Character creation: starting hit points are right, SRD casters get their spell choices, and the Skills step says where an already trained skill came from.
- A skill check uses the same ability scores as the passive scores, overrides included.
- Healing no longer clears failed death saves when that house rule is on.
- On narrow phones the sheet's controls wrap instead of running off the screen.

## 0.2.3 alpha

Released 12 October 2026. [Download it from GitHub Releases](https://github.com/nkvanch/Grimoire/releases/tag/v0.2.3-alpha).

APK SHA-256: b332fd370298d35bfc1f276fd3930767b200aa8407f99b58417802fc4e8a289a

Same signing key as 0.2.2, so it installs over 0.2.0, 0.2.1 or 0.2.2 as a normal update and keeps your characters.

### New

- Homebrew: a feature can be a card with nothing to track, usable as an action, bonus action or reaction without limit, like Cunning Action.
- Homebrew: a feature can spend a resource that already exists, such as a class's Ki or Wild Shape, or a pool another feature of the same class made, instead of creating a pool of its own.
- Homebrew: a pool's maximum can follow the proficiency bonus, an ability modifier or character level, and a class or subclass feature can raise a pool at its own level (4 dice, then 5 at 7th level, then 6 at 15th).
- Homebrew: every builder has an optional Source, a name and a link, for content that did not start in Grimoire. It is kept with the content, travels in packs and shows in the Library.

### Fixed

- A fresh install of 0.2.2 could not install the bundled SRD packs ("not signed by a key this app trusts"). They are signed now and install on first run.
- The feat builder's help text named two feats that are not in the SRD. It is generic now.

## 0.2.2 alpha

Released 11 October 2026. [Download it from GitHub Releases](https://github.com/nkvanch/Grimoire/releases/tag/v0.2.2-alpha).

APK SHA-256: 6d5827a1aaab2e3f08d17f7caab484507ab5b291e7248dd260d319483abedc80

Same signing key as 0.2.1, so it installs over 0.2.1 as a normal update and keeps your characters.

### New

- Wild Shape for the 2014 Druid is one card with a picker. It lists every SRD beast your Druid level allows, with its real walking, swimming, flying and climbing speeds, and the form's own attacks show as cards while you are shaped.
- Cantrip cards follow your character level. Fire Bolt shows 2d10 at 5th level, and a homebrew cantrip can upgrade at any levels and amounts you choose.
- Skill rolls use the advantage or disadvantage a character has from a feature, and the skill list shows ADV or DIS. Homebrew can target one skill or every check with an ability.
- A resource whose recharge the app cannot detect ("after a turn without moving", "12 days") says so and has a Reset button. No rest refills it by accident.
- A used card can ask what happened, so an effect that depends on a hit or a failed save is applied only when you confirm it, and once.
- A temporary speed from an ability (a fly speed for a minute) is now actually granted and counts down.
- Homebrew: an Advanced section in the trait editor for riders, timing, per-target effects, auras, healing from damage taken and derived rules, plus "use one ability instead of another", a movement speed for a while, an outcome that refunds a use, and an infusion bonus.
- Live Play: the DM sees passive scores, defenses and running effects on the party card, can run a hidden check against passives, and can preview what a hit does before applying it. Players see their allies' conditions and the enemies' state.

### Fixed

- A character with a homebrew feature that widens the spell list could fail to load and disappear from the character list. It loads again.
- Cantrip cards showed the base dice at every level.
- Skill rolls ignored a feature that gave advantage on that skill.

## 0.2.1 alpha

Released 9 October 2026. [Download it from GitHub Releases](https://github.com/nkvanch/Grimoire/releases/tag/v0.2.1-alpha).

APK SHA-256: `536e281fbc17dfc83f9771ac575742f1ea86588ff9f0c0d3dbd42b9759f44c0d`

Same signing key as 0.2.0, so it installs over 0.2.0 as a normal update and keeps your characters.

### New

- Homebrew can now widen a class's spell list for one character (for example a patron's expanded spells). The spell pickers on the sheet and in character creation both offer those spells.
- Homebrew can change the damage type and the die a spell shows on its card (a cantrip that deals fire damage on a d12 instead of its printed type and die).
- A new armor condition for homebrew effects: "while not wearing medium or heavy armor".

### Fixed

- The character creation Spells screen ignored a feature's expanded spell list. It now offers those spells.

## 0.2.0 alpha

Released 8 October 2026. [Download it from GitHub Releases](https://github.com/nkvanch/Grimoire/releases/tag/v0.2.0-alpha).

APK SHA-256: `f9d8f6a7a13da914594a536d675c1eb211d809e3549b4281ec530e82aea06dd5`

**The signing key changed.** 0.1.0 was signed with a key whose password was lost, so 0.2.0 is signed with a new Grimoire release key (certificate SHA-256 `d312ce98e33214db755b61fe7057fde567d0d29b856d396ee00b432cd053c27e`). Android will not install it over 0.1.0: export your characters from 0.1.0, uninstall it, install 0.2.0, then import them. Future updates will use the new key.

### New

- Both rulesets: characters follow the 2014 rules (SRD 5.1) or the 2024 rules (SRD 5.2.1). The 2024 side has all twelve classes with their SRD subclass, the nine species, the four SRD backgrounds, the SRD feats, Weapon Mastery, the 2024 equipment and magic items, and the 2024 spell list changes.
- Content now ships as two signed packs (SRD 5.1 and SRD 5.2.1) installed on first launch, instead of being compiled into the app.
- Campaigns: a Close Campaign / Switch button so you can leave a campaign and start or open another, and hosting only starts when you choose it.
- Campaign sync: the DM's private campaign notes are not sent to players.
- Live play: conditions can have a duration, and players get an End Turn control.
- Undo and redo for sheet changes, with a timeline of what changed.
- Previews before you commit: short and long rest, feat changes, equipment changes and level-up show what will change first.
- A progression planner that projects a single-class character's future levels.
- A test bench in the homebrew builders that runs a build through the same rules engine as a real character.
- Warlock pact slots recharge on a short rest in the 2024 rules.

### Fixed

- The Android navigation bar no longer covers buttons at the bottom of the encounter screens.
- Ammunition and ammunition cases no longer appear as weapons in the item browser.
- Background ability score increases of +1/+1/+1 select their chips automatically.
- Class names on sheets and the DM character view now follow the character's ruleset.

### Content

- This build contains only SRD 5.1 and SRD 5.2.1 (both CC-BY-4.0) and original content. Content from other books is not included in the app or the repository. See [docs/SRD_EDITION.md](docs/SRD_EDITION.md).

### Known limits

- Android only.
- Campaign sync is not encrypted and has no password. See [docs/ALPHA_LIMITATIONS.md](docs/ALPHA_LIMITATIONS.md).

## 0.1.0 alpha

The first alpha for testers, released 21 September 2026. [Download it from GitHub Releases](https://github.com/nkvanch/Grimoire/releases/tag/v0.1.0-alpha).

APK SHA-256: `9a29897c76f899332e1afc0fbd326665229ad4b9a769df5691e7a90e46d4f62a`

### In this build

- Character creation, level-up and a full character sheet.
- Homebrew builders for races, subraces, classes, subclasses, spells, items, monsters, feats, backgrounds and conditions, with a Test button in most of them.
- The Compendium in three modes: Official (bundled SRD content only), Homebrew (your library) and Packages (installed packs).
- Export Homebrew for one entry and everything it needs, and a multi-select Package Builder for several entries. Anything a package depends on is included automatically and shown on a review screen.
- Importing a `.grimoire-pack` with a preview first, grouped by type, added all together or not at all.
- Export Character and Import Character as Grimoire Character JSON, with PDF, Markdown and text copies for reading.
- Custom Rule Profiles, and point buy with a configurable budget.
- Optional campaign sync over the local network, with a room code or QR code.
- Only the permissions the app needs: camera (to scan a campaign QR code), local network and internet access for sync, storage access on older Android for import and export, and vibration. Microphone, biometrics and draw-over-apps are not requested.

### Content

- This build contains only SRD 5.1 (CC-BY-4.0) and original content. Content from other books is not included in the app or the repository.

### Known limits

- Android only.
- Reactive features and outcomes are shown as text and are not resolved automatically.
- A character file does not include the homebrew it uses.
- Campaign sync is not encrypted and has no password.
