import { connection } from "next/server";
import { getAuth } from "@/lib/auth-server";

export async function GET(request: Request) {
  await connection();
  return getAuth().handler(request);
}

export async function POST(request: Request) {
  return getAuth().handler(request);
}
