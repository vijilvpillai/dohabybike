# Doha by bike

A 3D riding game set in West Bay and the Corniche, Doha, built with three.js from OpenStreetMap streets, buildings and trees. Ride a bicycle, e-scooter or motorbike, drive a car, or sail a yacht or a dhow, with the keyboard or touch controls. One of the places is the Inland Sea, a desert for dune bashing: its shoreline is mapped, but the dunes and the camp are made up.

The car is electric and drives with one pedal: let go of W (or Go) and it slows, stops and holds. Shift gives full power. F changes the drive mode, Z the one-pedal strength, S brakes and then reverses, and Space is the handbrake. On a phone, tap the car's screen.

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
- `data/`: one map for each of the eleven areas you can ride in
- `photo/`: ground and wall textures
- `models/`: landmarks modelled in Blender

## Credits

Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) (ODbL). Textures from [Poly Haven](https://polyhaven.com) and [ambientCG](https://ambientcg.com) (CC0). Inspired by [bikenyc.netlify.app](https://bikenyc.netlify.app/).
