import CardEditor from "@/editor";

/** A new word is a card like any other, so it gets the same editor. */
export default function AddWord() {
  return <CardEditor word />;
}
