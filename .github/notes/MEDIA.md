# Where videos play

The public pages stream no video. Their play buttons open the same Payhip panel as Download, and the pages’ Content Security Policy allows no media.

Videos play on `unlock.html`, next to each download, after a valid key. The page asks the key server for a link to the real file; GitHub drops that link after about an hour and the player then asks for a new one. The first play claims the key for that browser, as a first download does. The server decides how many times each file can be opened (`PLAYS`).

Files must be H.264/AAC MP4 with the `moov` atom at the beginning, so that playback starts while they load.
