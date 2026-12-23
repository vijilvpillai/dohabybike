# Doha by bike

A 3D riding game set in West Bay and the Corniche, Doha, built with three.js from OpenStreetMap streets, buildings and trees. Ride a bicycle, e-scooter or motorbike, or drive a car, with the keyboard or touch controls.

## Run it

There is nothing to build, but the page has to come from a web server; opening `index.html` directly will not work.

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000. An internet connection is needed for three.js and the font.

## Files

- `index.html`: the page
- `css/style.css`: all styles
- `js/`: the game; `js/main.js` starts it
- `data/doha.json`: the map
- `photo/`: ground and wall textures

## Credits

Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) (ODbL). Textures from [Poly Haven](https://polyhaven.com) and [ambientCG](https://ambientcg.com) (CC0). Inspired by [bikenyc.netlify.app](https://bikenyc.netlify.app/).
