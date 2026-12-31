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
  Moon,
  Vegan,
  Wheat,
  Globe2,
  MapPin,
  Ship,
  Wind,
  Building2,
  Sprout,
} from "lucide-react";
import {
  capacity,
  crops,
  sites,
  projects,
  type Crop,
  type FarmAction,
  type FarmView,
} from "./garden";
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
  const Zoom = info.zoomed ? Globe2 : MapPin;
  const Weather = info.rain ? CloudRain : info.night ? Moon : Sun;
  const Lighting = info.night ? Sun : Moon;
  return (
    <>
      <div className="farm-hud">
        <div className="farm-balance">
          <Coins size={17} />
          <b>{coins}</b> coins
        </div>
        <div className="farm-weather">
          <Weather size={17} />
          {info.rain ? "Rain · 2× growth" : info.night ? "Clear skies" : "Sunshine"} ·{" "}
          {info.weatherSeconds}s
        </div>
        <div className="farm-navigation">
          <button
            title={info.night ? "Day view" : "Night view"}
            aria-label={info.night ? "Day view" : "Night view"}
            onClick={() => action("lighting")}
          >
            <Lighting size={18} />
          </button>
          <button
            title="Recenter camera"
            aria-label="Recenter camera"
            onClick={() => action("focus")}
          >
            <Crosshair size={18} />
          </button>
          <button className="earth-land" onClick={() => action("zoom")}>
            <Zoom size={18} />
            {info.zoomed ? "View globe" : "Explore region"}
          </button>
        </div>
      </div>
      <div className="farm-panel">
        <div className="farm-heading">
          <button aria-label="Previous region" onClick={() => action("previous")}>
            <ChevronLeft />
          </button>
          <div>
            <small>
              Region {info.index + 1} of {sites.length} · {info.completed}/
              {projects.length * sites.length} built
            </small>
            <strong>{sites[info.index].name}</strong>
          </div>
          <button aria-label="Next region" onClick={() => action("next")}>
            <ChevronRight />
          </button>
        </div>
        <div className="earth-tabs">
          <button aria-pressed={info.tab === "city"} onClick={() => action("city")}>
            <Building2 size={16} /> City
          </button>
          <button aria-pressed={info.tab === "farm"} onClick={() => action("farm")}>
            <Sprout size={16} /> Farm {info.ready > 0 && <b>{info.ready}</b>}
          </button>
        </div>
        {info.tab === "city" ? (
          <CityControls {...props} />
        ) : (
          <FieldControls key={info.index} {...props} />
        )}
        <p className="farm-note">
          {info.saved
            ? "Saved on this device"
            : "Storage unavailable · Progress lasts until you leave"}
          {" · "}
          <a href="/arcade/earth/credits.txt" target="_blank" rel="noreferrer">
            Map credits
          </a>
        </p>
      </div>
    </>
  );
}

function CityControls({ info, coins, action }: Props) {
  const { route } = info;
  const project = projects[route.level];
  const Icon = [Wind, Ship, Building2][route.level] ?? Building2;
  const elsewhere = info.earnings.findIndex((amount, i) => amount > 0 && i !== info.index);
  return (
    <>
      <div className="earth-service">
        <div className="earth-title">
          <Ship size={19} /> River ferry <b>+{route.fare} / trip</b>
        </div>
        <progress aria-label="Ferry crossing" value={route.progress} max={1} />
        <span>
          {route.trips === route.limit
            ? "Docked · Collect to sail again"
            : route.sailing
              ? route.trips +
                " of " +
                route.limit +
                " stored · Next in " +
                duration(route.remaining)
              : duration(route.remaining) +
                " per trip · " +
                (route.limit === 1 ? "Runs offline" : "Stores 12 trips offline")}
        </span>
        <button
          className="farm-submit"
          disabled={route.sailing && !route.income}
          onClick={() => action(route.income ? "collect" : "dispatch")}
        >
          {route.income
            ? "Collect " + route.income + " coins"
            : route.sailing
              ? "Ferry sailing…"
              : "Send ferry"}
        </button>
      </div>
      <div className="earth-service">
        <div className="earth-title">
          <Icon size={19} />
          {project?.name ?? "City complete"}
          <b>
            {route.level} / {projects.length}
          </b>
        </div>
        <span>{project?.benefit ?? "All projects built · Explore another region"}</span>
        {project && (
          <button
            className="farm-submit earth-build"
            disabled={!!route.income || coins < project.price}
            onClick={() => action("build")}
          >
            {route.income
              ? "Collect fare before building"
              : "Build for " + project.price + " coins"}
          </button>
        )}
      </div>
      {elsewhere >= 0 && (
        <p className="farm-note">
          {sites[elsewhere].name} · {info.earnings[elsewhere]} coins ready
        </p>
      )}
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
