import { coatPresetById, horseTypeById } from "../game/horseTypes.js";

/** Portrait of a horse in its own coat. */
export function HorseThumb({ typeId, coatId }) {
  const id = coatPresetById(coatId ?? horseTypeById(typeId).defaultCoatId).id;
  return <span className="horse-thumb"><img src={`/images/horses/coat-${id}.webp`} alt="" /></span>;
}
