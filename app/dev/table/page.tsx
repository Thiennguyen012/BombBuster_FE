import { notFound } from "next/navigation";
import TablePreview from "../../../components/table/TablePreview";

export default function DevTablePage() {
  if (process.env.NODE_ENV === "production") notFound();
  return <TablePreview />;
}
