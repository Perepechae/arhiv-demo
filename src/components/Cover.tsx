import type { Work } from '../data/schema';
import { typeLabels } from '../data/schema';
export function Cover({
  work,
  large = false,
}: {
  work: Pick<Work, 'cover' | 'title' | 'type'>;
  large?: boolean;
}) {
  return (
    <div
      className={`work-cover cover-${work.cover} ${large ? 'cover-large' : ''}`}
      aria-label={`Превью: ${work.title}`}
      role="img"
    >
      {work.cover === 'history' ? (
        <div className="history-cover">
          <div>
            <small>ИСТОРИЯ / ПРОЕКТ</small>
            <strong>
              Российская
              <br />
              империя
            </strong>
            <p>Интерактивная хронология</p>
            <span className="history-rule" />
            {large && <span className="preview-cta">Начать изучение</span>}
          </div>
          <div className="history-frame">{large && '1721'}</div>
        </div>
      ) : work.cover === 'quiz' ? (
        <div className="quiz-cover">
          <small>ИСТОРИЧЕСКИЙ КВИЗ</small>
          <p>Вопрос 01 / 12</p>
          <strong>
            Какой год изменил
            <br />
            историю России?
          </strong>
          <div className="quiz-answers">
            <span>1700</span>
            <span>1721</span>
            <span>1762</span>
            <span>1812</span>
          </div>
        </div>
      ) : work.cover === 'slides' ? (
        <div className="slides-cover">
          <small>ИСТОРИЯ / 1598—1613</small>
          <strong>
            Смутное
            <br />
            время
          </strong>
          <p>Учебная презентация</p>
          <b>01</b>
        </div>
      ) : work.cover === 'design' ? (
        <div className="design-cover">
          <div>
            <small>MUSEUM / DESIGN</small>
            <strong>
              Город
              <br />и время
            </strong>
          </div>
          <div className="design-art">
            <i />
            <i />
            <i />
          </div>
        </div>
      ) : work.cover === 'article' || work.cover === 'algebra' ? (
        <div className="paper-cover">
          <small>{work.cover === 'article' ? 'ИССЛЕДОВАНИЕ' : 'ПРАКТИЧЕСКАЯ РАБОТА'}</small>
          <strong>
            {work.cover === 'article' ? (
              'Реформы Петра I'
            ) : (
              <>
                Линейная
                <br />
                алгебра
              </>
            )}
          </strong>
          <p>{work.cover === 'article' ? 'История России' : ''}</p>
          <div className="paper-lines">
            <i />
            <i />
            <i />
            <i />
            <i />
            <i />
          </div>
        </div>
      ) : (
        <div className="generic-cover">
          <small>{typeLabels[work.type]}</small>
          <strong>{work.title}</strong>
          <span>Демонстрационный материал</span>
        </div>
      )}
    </div>
  );
}
