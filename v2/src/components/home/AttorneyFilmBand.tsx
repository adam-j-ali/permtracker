import { ExplainerFilm } from "./ExplainerFilm";
import { HOME_WIDTH } from "./homeWidth";
import { FILM_ATTORNEYS } from "@/lib/constants/films";
import { SECTION_TITLE } from "@/lib/pageTitle";

/** The attorneys' film on their own page, between the picture of the app and the walk through its pages. */
export function AttorneyFilmBand() {
  return (
    <section aria-labelledby="film-heading" className="border-b-2 border-border bg-background">
      <div className={`mx-auto grid ${HOME_WIDTH} grid-cols-1 gap-6 px-4 py-12 sm:px-8 sm:py-16 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-center lg:gap-12 [&>*]:min-w-0`}>
        <div>
          <h2 id="film-heading" className={SECTION_TITLE}>
            Watch how PERM Tracker works
          </h2>{" "}
          <p className="mt-2 max-w-xl text-base text-soft">
            This short film follows a case from the first date you enter to the client who can look for themselves.
          </p>
        </div>{" "}
        <ExplainerFilm film={FILM_ATTORNEYS} />
      </div>
    </section>
  );
}
