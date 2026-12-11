import type { Metadata } from "next";
import "./globals.css";
export const metadata: Metadata = { title: "DocuMind — Your documents, understood.", description: "Private document intelligence with verifiable sources." };
export default function RootLayout({children}:{children:React.ReactNode}){
  return <html lang="en"><body>{children}</body></html>;
}
