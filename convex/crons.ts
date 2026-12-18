import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

crons.interval("raid janitor", { minutes: 1 }, internal.cronsNode.janitor, {});

export default crons;
