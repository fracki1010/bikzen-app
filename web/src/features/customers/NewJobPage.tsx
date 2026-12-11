import { Link, useParams } from "react-router";
import { JobForm } from "./JobForm";

export function NewJobPage() {
  const { bikeId = "" } = useParams();

  return (
    <section className="flex flex-col gap-4 p-4">
      <Link to={`/bikes/${bikeId}`} className="flex min-h-11 items-center text-neutral-600">
        ← Bike
      </Link>

      <h2 className="text-xl font-semibold">Register job</h2>
      <JobForm bikeId={bikeId} />
    </section>
  );
}
