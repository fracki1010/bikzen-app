import { useParams } from "react-router";
import { JobForm } from "./JobForm";

export function NewJobPage() {
  const { bikeId = "" } = useParams();

  return <JobForm bikeId={bikeId} />;
}
