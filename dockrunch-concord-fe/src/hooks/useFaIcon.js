import { FontAwesomeIcon } from "@fortawesome/react-fontawesome";
import { findIconDefinition } from '@fortawesome/fontawesome-svg-core';
import { fas } from '@fortawesome/free-solid-svg-icons';
import { far } from '@fortawesome/free-regular-svg-icons';
// Add all icon packs to the library
import { library } from '@fortawesome/fontawesome-svg-core';
library.add(fas, far); // Add fab if using brand icons

export default function useFaIcon() {
    const FaIcon = ({ iconName }) => {
        const iconDefinition = findIconDefinition({ iconName });
        return <FontAwesomeIcon icon={iconDefinition} />;
    }
    return FaIcon
}