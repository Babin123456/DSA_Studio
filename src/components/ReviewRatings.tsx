import { rateRevision, ratings, type Rating, type ReviewSchedule } from "@/lib/revision-schedule";

export function ReviewRatings({
  title,
  entry,
  disabled,
  onRate,
}: {
  title: string;
  entry?: ReviewSchedule;
  disabled: boolean;
  onRate: (rating: Rating) => void;
}) {
  return (
    <div
      role="group"
      aria-label={"Rate your recall of " + title}
      className="mt-2 flex flex-wrap gap-2"
    >
      {ratings.map((rating) => {
        const { interval } = rateRevision(entry ?? {}, rating);
        const preview = interval === 1 ? "Tomorrow" : "In " + interval + " days";

        return (
          <button
            key={rating}
            type="button"
            disabled={disabled}
            onClick={() => onRate(rating)}
            aria-label={`${rating} ${preview}`}
            className="rounded-lg border border-border bg-card px-3 py-2 text-left text-sm font-medium hover:bg-accent focus-visible:outline-2 focus-visible:outline-ring disabled:opacity-50"
          >
            {rating}
            <span className="block text-xs font-normal text-muted-foreground">{preview}</span>
          </button>
        );
      })}
    </div>
  );
}
