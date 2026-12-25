import fox from "@/assets/animals/fox.svg?raw"
import owl from "@/assets/animals/owl.svg?raw"
import rabbit from "@/assets/animals/rabbit.svg?raw"
import bear from "@/assets/animals/bear.svg?raw"

const ANIMALS = [
  { name: "fox", svg: fox },
  { name: "owl", svg: owl },
  { name: "rabbit", svg: rabbit },
  { name: "bear", svg: bear },
]

// One animal per seat. The art is inline so its eyes and ears can move.
export default function PlayerAnimal({
  index,
  mood,
}: {
  index: number
  mood?: "turn" | "joy" | "sad"
}) {
  const { name, svg } = ANIMALS[index % ANIMALS.length]
  return (
    <span
      aria-hidden="true"
      className={`animal animal-${name}`}
      data-mood={mood}
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  )
}
