/**
 * Real photographs of each disease on a real leaf, shown on the result screen next to
 * the farmer's own photo ("compare with your leaf"). Replaces the 3D Leaf Lab, which
 * the owner rejected as not real.
 *
 *   plantvillage — PlantVillage dataset (Hughes & Salathé; Penn State), CC BY-SA 3.0,
 *                  github.com/spMohanty/PlantVillage-Dataset — the photos the model's
 *                  classes come from. 256 × 256, metadata stripped.
 *   commons      — "Spilocaea oleagina.jpg", Wikimedia Commons, public domain
 *                  (Eric Coffinet). Resized to 720 px.
 *
 * Credits: assets/photos/CREDITS.md and the in-app sources text (farm.sourcesBody).
 * No photo — and so no comparison — for HLB (intercepted, not in Tunisia), tomato
 * target spot (no candidate showed the symptom clearly) and olive bud mite (no
 * licensed photo found). test/symptomPhotos.test.js keeps this list honest.
 */
export const SYMPTOM_PHOTOS = {
  Apple___Apple_scab: { source: require('../../assets/photos/symptoms/apple-scab.jpg'), credit: 'plantvillage' },
  Apple___Black_rot: { source: require('../../assets/photos/symptoms/apple-black-rot.jpg'), credit: 'plantvillage' },
  Apple___Cedar_apple_rust: { source: require('../../assets/photos/symptoms/apple-cedar-rust.jpg'), credit: 'plantvillage' },
  Grape___Black_rot: { source: require('../../assets/photos/symptoms/grape-black-rot.jpg'), credit: 'plantvillage' },
  'Grape___Esca_(Black_Measles)': { source: require('../../assets/photos/symptoms/grape-esca.jpg'), credit: 'plantvillage' },
  'Grape___Leaf_blight_(Isariopsis_Leaf_Spot)': { source: require('../../assets/photos/symptoms/grape-leaf-blight.jpg'), credit: 'plantvillage' },
  Peach___Bacterial_spot: { source: require('../../assets/photos/symptoms/peach-bacterial-spot.jpg'), credit: 'plantvillage' },
  Pepper___Bacterial_spot: { source: require('../../assets/photos/symptoms/pepper-bacterial-spot.jpg'), credit: 'plantvillage' },
  Potato___Early_blight: { source: require('../../assets/photos/symptoms/potato-early-blight.jpg'), credit: 'plantvillage' },
  Potato___Late_blight: { source: require('../../assets/photos/symptoms/potato-late-blight.jpg'), credit: 'plantvillage' },
  Tomato___Bacterial_spot: { source: require('../../assets/photos/symptoms/tomato-bacterial-spot.jpg'), credit: 'plantvillage' },
  Tomato___Early_blight: { source: require('../../assets/photos/symptoms/tomato-early-blight.jpg'), credit: 'plantvillage' },
  Tomato___Late_blight: { source: require('../../assets/photos/symptoms/tomato-late-blight.jpg'), credit: 'plantvillage' },
  Tomato___Leaf_Mold: { source: require('../../assets/photos/symptoms/tomato-leaf-mold.jpg'), credit: 'plantvillage' },
  Tomato___Septoria_leaf_spot: { source: require('../../assets/photos/symptoms/tomato-septoria.jpg'), credit: 'plantvillage' },
  'Tomato___Spider_mites Two-spotted_spider_mite': { source: require('../../assets/photos/symptoms/tomato-spider-mites.jpg'), credit: 'plantvillage' },
  Tomato___Tomato_mosaic_virus: { source: require('../../assets/photos/symptoms/tomato-mosaic.jpg'), credit: 'plantvillage' },
  Tomato___Tomato_Yellow_Leaf_Curl_Virus: { source: require('../../assets/photos/symptoms/tomato-yellow-leaf-curl.jpg'), credit: 'plantvillage' },
  // 4:3, several leaves on a dark sheet: shown whole, not cropped to a square
  olive___peacock_spot: { source: require('../../assets/photos/symptoms/olive-peacock-spot.jpg'), credit: 'commons', contain: true },
};

export const symptomPhoto = (className) => SYMPTOM_PHOTOS[className] || null;
