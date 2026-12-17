import { useState } from "react";
import {
  Carrot,
  ChevronLeft,
  ChevronRight,
  CloudRain,
  Coins,
  Crosshair,
  LockKeyhole,
  Sun,
  Vegan,
  Wheat,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { capacity, crops, sites, type Crop, type FarmAction, type FarmView } from "./garden";
import "./farm.css";

interface Props {
  info: FarmView;
  coins: number;
  action: (command: FarmAction) => void;
}
const icons = { wheat: Wheat, carrots: Carrot, pumpkins: Vegan };
function duration(seconds: number) {
  return seconds < 60
    ? seconds + "s"
    : Math.floor(seconds / 60) + "m" + (seconds % 60 ? " " + (seconds % 60) + "s" : "");
}
export function FarmPanel(props: Props) {
  const { info, action, coins } = props;
  const Zoom = info.zoomed ? ZoomOut : ZoomIn;
  const Weather = info.rain ? CloudRain : Sun;
  return (
    <>
      <div className="farm-hud">
        <div className="farm-balance">
          <Coins size={17} />
          <b>{coins}</b> coins
        </div>
        <div className="farm-weather">
          <Weather size={17} />
          {info.rain ? "Rain · 2× growth" : "Sunshine"} · {info.weatherSeconds}s
        </div>
        <div className="farm-navigation">
          <button title="Locate field" aria-label="Locate field" onClick={() => action("focus")}>
            <Crosshair size={18} />
          </button>
          <button
            aria-label={info.zoomed ? "View globe" : "Zoom into field"}
            title={info.zoomed ? "View globe" : "Zoom into field"}
            onClick={() => action("zoom")}
          >
            <Zoom size={18} />
          </button>
        </div>
      </div>
      <div className="farm-panel">
        <div className="farm-heading">
          <button aria-label="Previous field" onClick={() => action("previous")}>
            <ChevronLeft />
          </button>
          <div>
            <small>
              Field {info.index + 1} of {sites.length} · {info.ready} ready
            </small>
            <strong>{sites[info.index].name}</strong>
          </div>
          <button aria-label="Next field" onClick={() => action("next")}>
            <ChevronRight />
          </button>
        </div>
        <FieldControls key={info.index} {...props} />
        <p className="farm-note">
          {info.saved
            ? "Grows offline · Saved in this browser"
            : "Storage unavailable · Progress lasts until you leave"}
        </p>
      </div>
    </>
  );
}

function FieldControls({ info, coins, action }: Props) {
  const [seed, choose] = useState<Crop>(info.crop ?? "wheat");
  const site = sites[info.index];
  if (info.locked)
    return (
      <>
        <div className="farm-bin">
          <LockKeyhole size={25} /> <span>Unlock another field to grow more crops at once.</span>
        </div>
        <button
          className="farm-submit"
          disabled={coins < site.price}
          onClick={() => action("unlock")}
        >
          Unlock for {site.price} coins
        </button>
      </>
    );
  const crop = info.crop && crops[info.crop];
  const value = crop ? crop.value * info.harvests : 0;
  const growing = crop && !value;
  return (
    <>
      <div className="farm-yield">
        <div>
          {crop ? crop.name + " · " + info.harvests + "/" + capacity + " stored" : "Ready to plant"}
          <b>
            {info.harvests === capacity
              ? "Full"
              : crop
                ? duration(info.secondsLeft) + " left"
                : "Free seeds"}
          </b>
        </div>
        <progress value={info.progress} max={1} aria-label="Crop growth" />
        <span>
          {info.harvests === capacity
            ? "Collect to resume growth."
            : "Crops regrow and store up to 12 harvests."}
        </span>
      </div>
      <div className="farm-seeds">
        {(Object.keys(crops) as Crop[]).map((id) => {
          const Icon = icons[id],
            item = crops[id];
          return (
            <button key={id} aria-pressed={id === seed} onClick={() => choose(id)}>
              <Icon size={20} />
              <b>{item.name}</b>
              <span>
                {duration(item.seconds)} · +{item.value}
              </span>
            </button>
          );
        })}
      </div>
      <button className="farm-submit" disabled={!!growing} onClick={() => action(seed)}>
        {growing
          ? "Growing " + crop.name.toLowerCase() + "…"
          : value
            ? "Collect " +
              value +
              " & " +
              (seed === info.crop ? "replant" : "plant " + crops[seed].name.toLowerCase())
            : "Plant " + crops[seed].name.toLowerCase()}
      </button>
    </>
  );
}
