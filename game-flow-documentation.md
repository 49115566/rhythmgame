Game Design Documentation  
**Vision**

	Rhythm games have taken a steady hold on the mobile market, but the vast majority use a “falling notes” style, where notes move from the top to the bottom of the screen. However, a 2011 study found that the most intuitive rhythm gameplay style is “spreading notes,” in which notes emanate from the center and move toward the edges of the screen. However, other than a select few titles, this variant of gameplay is vastly underrepresented in the sphere. Our game, \[INSERT COOL TITLE\], aims to test out this variant of gameplay to see if it could be a more intuitive rhythm game than the normal “falling notes” style, hoping to draw a crowd of both experienced and new rhythm game players.

**Gameplay Loop**

	The main way \[INSERT COOL TITLE\] aims to keep players coming back is through an in-game currency mechanic. Players get coins for scoring well on songs; the harder the song, the more money they receive. They also get bonuses for Full Combos, All Perfects, and First-Time Clears on new songs.   
	The gameplay loop is this:  
	Song selection → Play Rhythm Game → See scores/get currency → Repeat  
	There will be a shop tab on the song selection screen for players to exchange their currency, and a “take me to the store” option when players receive coins at the end of every game.   
	  
**Systems**

	As previously mentioned, there is an in-game shop for players to purchase items with their coins. Items will include small items like tap sounds, medium items like gameplay skins, and large items like new partner mascot outfits. The mascot is present during song selection and at score overview, but this can be toggled off in the settings.   
	The rhythm game itself will be in a “spreading notes” style in landscape orientation, emanating from the center with one to three possible lanes on each side. There will be tap, flick inward, slide up/down, and hold notes. For flick inward notes, the player will slightly swipe towards the center of the screen; it is not a grandiose movement and has the same weight as a tap note. For up/down slides, players will quickly swipe up/down across the rows. This will change the number of rows there are. If a player misses this, the game will compress the notes down to whatever lanes are available. For example, if a player was supposed to go from two to three lanes and misses that swipe, all notes that would’ve been in the new lane will go to the middle lane. This is to maintain consistency across plays (i.e., if two players miss the same up slide, they should have the same chart to play, rather than having them be randomly generated and giving someone an easier chart).  
	There is also a “break” note which will be hit in the center of the screen. This will indicate a beat drop in the song and give bonus points. This note will not have judgment on it: either players hit it, or they don’t.   
	Player scoring will be divided into four categories: Perfect, Good, Bad, and Miss. The timing for each note will be as follows:  
	Perfect \- \+/- 41.7 ms  
	Good \- \+/- 41.7 \- 85 ms  
	Bad \-  \+/- 85 ms \- 125 ms  
	Miss \-  \+/- 125 ms  
	If players obtain only Perfect note scoring for the song, it will be marked as an All Perfect. If players obtain only Perfect and Good note scoring for the song, it will be marked as a Full Combo. Perfect and Good scores continue the combo and add 100% and 50% to the score, respectively, and Bad and Miss break the combo and do not add to the player's score. 

**Content**  
	In-game content will include songs, multiple difficulty levels, and the shop with access to more mascot costumes, tap sounds, and gameplay skins. For the beta test, there will be 1-2 songs to give players a feel for the game, but in the real release, there will be 30+ songs to start, including a variety of genres such as pop, EDM, and classical.   
	As a beta, there will be three difficulties: easy, normal, and hard. The difficulty will scale from hard for professional players to normal for experienced players to easy for first-time players. 

**UX/UI Wireframes**  
