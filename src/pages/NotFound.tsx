import { Button } from "@/components/ui/button"
import BoardArt from "@/components/BoardArt"
import PageSplit from "@/components/PageSplit"
import { useTranslation } from "react-i18next"
import { useNavigate } from "react-router"
export default function NotFound() {
  const { t } = useTranslation("errors")
  const navigate = useNavigate()
  return (
    <PageSplit art={<BoardArt word="L OS T" />}>
      <div>
        <h1 className="page-heading">{t("notFound.title")}</h1>
        <p className="page-copy">{t("notFound.description")}</p>
      </div>
      <Button className="page-action" onClick={() => navigate("/")}>
        {t("notFound.back")}
      </Button>
    </PageSplit>
  )
}
