# Bot model ko halka karna (optional, ~15k tri -> ~4k tri)

Game pehle `public/models/Military_Male_01_lite.glb` dhundta hai. Na mile to purana `Military_Male_01.glb` chalta hai.

Apne PC par (Node installed ho), `public/models/` mein:

    npx gltfpack -i Military_Male_01.glb -o Military_Male_01_lite.glb -si 0.28 -kn -km -ke -cc

Flags ki wajah:
- `-si 0.28`  : ~28% triangles rakho (0.22 .. 0.35 aazma sakte hain; shakal dekh kar chunein)
- `-kn`       : named nodes/bones rakho  -> `Bip01_*` bones naam se dhundhe jate hain, ye zaroori hai
- `-km`       : named materials rakho    -> knife `sm002_combat_knife` material naam se pehchana jata hai
- `-ke`       : extras rakho
- `-cc`       : meshopt compression (game MeshoptDecoder use karta hai)

NA lagayein: `-tc` (KTX2 textures; game ka GLTFLoader KTX2 nahi padhta) aur `-mm` (materials merge; knife/hit-flash toot jayega).

Check: game mein bot ka chalna, nishana aur hathiyar normal hon, aur knife sirf zaroorat par dikhe.
