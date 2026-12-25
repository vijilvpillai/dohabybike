# Doha by bike

A 3D riding game set in West Bay and the Corniche, Doha, built with three.js from OpenStreetMap streets, buildings and trees. Ride a bicycle, e-scooter or motorbike, drive a car, or sail a yacht or a dhow, with the keyboard or touch controls. One of the places is the Inland Sea, a desert for dune bashing: its shoreline is mapped, but the dunes and the camp are made up.

The car is electric and drives with one pedal: let go of W (or Go) and it slows, stops and holds. Shift gives full power. F changes the drive mode, Z the one-pedal strength, S brakes and then reverses, and Space is the handbrake. On a phone, tap the car's screen. The camera button (C) goes through your own view (in the car, the driver's seat, with working mirrors on a computer) and two views from outside. The Bird's eye button (H) switches to a view from high up and back. Scroll or pinch to zoom it, and drag to tilt it from straight down to the skyline. In the other views, drag up to see the tops of the towers.

Traffic lights have cameras. Cross on red in a car or on a motorbike and you get a challan, a traffic fine, with a photo; the menu keeps your record.

Tap the blue sign, or press G, to search for a street or one of Doha's main attractions, in any area.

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
- `data/`: one map for each of the twelve areas you can ride in
- `photo/`: ground and wall textures
- `models/`: landmarks modelled in Blender

## Credits

Map data © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) (ODbL). Textures from [Poly Haven](https://polyhaven.com) and [ambientCG](https://ambientcg.com) (CC0). Inspired by [bikenyc.netlify.app](https://bikenyc.netlify.app/).
