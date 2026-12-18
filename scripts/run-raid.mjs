const url = process.env.CONVEX_URL;
if (!url) {
  console.log("CONVEX_URL is not set. Scheduled raid skipped.");
  process.exit(0);
}
console.log("Scheduled raid hook is wired. Launch the standard raid from the live lobby or convex run.");
